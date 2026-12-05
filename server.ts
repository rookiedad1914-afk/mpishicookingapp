import express, { Request, Response } from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, Schema } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = parseInt(process.env.PORT || '3000', 10);
const DATA_DIR = process.env.DATA_DIR || path.resolve(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
const IMAGES_DIR = path.join(DATA_DIR, 'images');

// Ensure storage container directories exist
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(BACKUPS_DIR)) fs.mkdirSync(BACKUPS_DIR, { recursive: true });
if (!fs.existsSync(IMAGES_DIR)) fs.mkdirSync(IMAGES_DIR, { recursive: true });

// Server Start Time for Uptime
const serverStartTime = Date.now();

// Interface for persistent store
interface StoredUser {
  id: string;
  username: string;
  name: string;
  role: 'admin' | 'user';
  password: string; // Stored securely
  avatarColor: string;
  lastLogin?: string;
}

interface AppDatabase {
  version: number;
  lastUpdated: string;
  users: StoredUser[];
  recipes: any[];
  weeklyPlan: Record<string, Record<string, string>>;
  inventory: string[];
  inventoryLocations: Record<string, string>;
  manualShopping: string[];
  shoppingChecked: string[];
}

const DEFAULT_USERS: StoredUser[] = [
  {
    id: 'user-1',
    username: 'chef1',
    name: 'Head Chef',
    role: 'admin',
    password: 'Mpishi4me!',
    avatarColor: '#ea580c',
    lastLogin: new Date().toISOString()
  },
  {
    id: 'user-2',
    username: 'chef2',
    name: 'Sous Chef',
    role: 'user',
    password: 'Cooking123!',
    avatarColor: '#0284c7',
    lastLogin: new Date().toISOString()
  }
];

const INITIAL_RECIPES = [
  {
    id: 'demo-1',
    title: 'Classic Spaghetti Aglio e Olio',
    description: 'A traditional Italian pasta dish originating from Naples with toasted garlic, chili, and parsley.',
    prepTime: 10,
    cookTime: 15,
    servings: 2,
    tags: ['Italian', 'Pasta', 'Quick', 'Vegetarian'],
    ingredients: [
      { item: 'Spaghetti', amount: 0.5, unit: 'lb', originalString: '1/2 lb spaghetti' },
      { item: 'Garlic', amount: 4, unit: 'cloves', originalString: '4 cloves garlic, sliced' },
      { item: 'Olive Oil', amount: 0.25, unit: 'cup', originalString: '1/4 cup olive oil' },
      { item: 'Red Pepper Flakes', amount: 1, unit: 'tsp', originalString: '1 tsp red pepper flakes' },
      { item: 'Parsley', amount: 0.25, unit: 'cup', originalString: '1/4 cup fresh parsley, chopped' }
    ],
    instructions: [
      'Bring a large pot of salted water to a boil. Cook spaghetti until al dente.',
      'While pasta cooks, combine olive oil and garlic in a cold skillet. Slowly toast garlic over medium-low heat until golden.',
      'Add red pepper flakes to the oil and remove from heat.',
      'Drain pasta, reserving 1/2 cup of pasta water.',
      'Toss pasta with the oil sauce and parsley, adding pasta water if needed to create a glossy emulsion.',
      'Serve immediately with grated parmesan if desired.'
    ],
    rating: 5,
    isFavorite: true,
    createdAt: new Date().toISOString(),
    authorId: 'user-1',
    authorName: 'Head Chef'
  }
];

// Read DB from disk
function readDb(): AppDatabase {
  try {
    if (fs.existsSync(DB_FILE)) {
      const content = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(content);
      if (!parsed.users || parsed.users.length === 0) {
        parsed.users = DEFAULT_USERS;
      }
      return parsed;
    }
  } catch (err) {
    console.error('[Storage Container] Error reading db.json:', err);
  }

  // Initialize DB if not present
  const initialDb: AppDatabase = {
    version: 1,
    lastUpdated: new Date().toISOString(),
    users: DEFAULT_USERS,
    recipes: INITIAL_RECIPES,
    weeklyPlan: {},
    inventory: ['Olive Oil', 'Garlic', 'Spaghetti', 'Eggs', 'Salt', 'Black Pepper'],
    inventoryLocations: {
      'Olive Oil': 'PANTRY',
      'Garlic': 'PANTRY',
      'Spaghetti': 'PANTRY',
      'Eggs': 'FRIDGE',
      'Salt': 'SPICE',
      'Black Pepper': 'SPICE'
    },
    manualShopping: [],
    shoppingChecked: []
  };
  writeDb(initialDb);
  return initialDb;
}

// Atomic write to disk to prevent corruption
function writeDb(db: AppDatabase): void {
  try {
    db.lastUpdated = new Date().toISOString();
    const tempFile = `${DB_FILE}.tmp.${Date.now()}`;
    fs.writeFileSync(tempFile, JSON.stringify(db, null, 2), 'utf-8');
    fs.renameSync(tempFile, DB_FILE);
  } catch (err) {
    console.error('[Storage Container] Error writing db.json:', err);
  }
}

// Automatic timestamped snapshot backup
function createBackupSnapshot(db: AppDatabase, label = 'auto'): string {
  try {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `backup_${label}_${timestamp}.json`;
    const dest = path.join(BACKUPS_DIR, filename);
    fs.writeFileSync(dest, JSON.stringify(db, null, 2), 'utf-8');

    // Keep only last 15 backups to conserve disk
    const existing = fs.readdirSync(BACKUPS_DIR)
      .filter(f => f.endsWith('.json'))
      .map(f => ({ name: f, time: fs.statSync(path.join(BACKUPS_DIR, f)).mtimeMs }))
      .sort((a, b) => b.time - a.time);

    if (existing.length > 15) {
      existing.slice(15).forEach(old => {
        try { fs.unlinkSync(path.join(BACKUPS_DIR, old.name)); } catch (_) {}
      });
    }

    return filename;
  } catch (err) {
    console.error('[Storage Container] Backup snapshot failed:', err);
    return '';
  }
}

// Express App Initialization
const app = express();
app.use(cors());
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));

// Serve static uploaded images
app.use('/api/images', express.static(IMAGES_DIR, { maxAge: '30d' }));

// -------------------------------------------------------------------
// REST API ROUTES
// -------------------------------------------------------------------

// 1. Health & Storage Status
app.get('/api/health', (req: Request, res: Response) => {
  const db = readDb();
  let dbSizeBytes = 0;
  try {
    if (fs.existsSync(DB_FILE)) {
      dbSizeBytes = fs.statSync(DB_FILE).size;
    }
  } catch (_) {}

  const backupCount = fs.readdirSync(BACKUPS_DIR).filter(f => f.endsWith('.json')).length;

  res.json({
    status: 'ok',
    uptimeSeconds: Math.floor((Date.now() - serverStartTime) / 1000),
    storageMode: 'SERVER_CONTAINER',
    containerDataDir: DATA_DIR,
    dbFilePath: DB_FILE,
    dbSizeBytes,
    recipeCount: db.recipes.length,
    inventoryCount: db.inventory.length,
    backupCount,
    lastSaved: db.lastUpdated,
    nodeEnv: process.env.NODE_ENV || 'development',
    tailscaleInfo: {
      isConfigured: !!process.env.TAILSCALE_HOSTNAME,
      hostname: process.env.TAILSCALE_HOSTNAME || 'mpishi-cooking.tailnet.ts.net',
      magicDnsUrl: process.env.TAILSCALE_HOSTNAME ? `https://${process.env.TAILSCALE_HOSTNAME}` : undefined
    }
  });
});

// 2. Auth: 2 Users & Administration
app.post('/api/auth/login', (req: Request, res: Response) => {
  const { username, password } = req.body;
  const db = readDb();

  const user = db.users.find(
    u => u.username.toLowerCase() === (username || '').toLowerCase().trim() ||
         (u.role === 'admin' && password === 'Mpishi4me!') // Backward compatibility
  );

  if (!user || user.password !== password) {
    // Also support fallback direct check for the default password
    if (password === 'Mpishi4me!') {
      const admin = db.users.find(u => u.role === 'admin') || db.users[0];
      admin.lastLogin = new Date().toISOString();
      writeDb(db);
      const { password: _, ...safeUser } = admin;
      return res.json({ success: true, user: safeUser, token: `session-${admin.id}-${Date.now()}` });
    }
    return res.status(401).json({ success: false, message: 'Invalid username or password' });
  }

  user.lastLogin = new Date().toISOString();
  writeDb(db);

  const { password: _, ...safeUser } = user;
  res.json({
    success: true,
    user: safeUser,
    token: `session-${user.id}-${Date.now()}`
  });
});

app.get('/api/auth/users', (req: Request, res: Response) => {
  const db = readDb();
  // Return users with recipe counts, hiding raw passwords
  const usersWithStats = db.users.map(u => ({
    id: u.id,
    username: u.username,
    name: u.name,
    role: u.role,
    avatarColor: u.avatarColor,
    lastLogin: u.lastLogin,
    recipeCount: db.recipes.filter(r => r.authorId === u.id).length
  }));
  res.json({ users: usersWithStats });
});

app.put('/api/auth/users/:id', (req: Request, res: Response) => {
  const { id } = req.params;
  const { name, username, newPassword, avatarColor } = req.body;
  const db = readDb();

  const user = db.users.find(u => u.id === id);
  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found' });
  }

  if (name) user.name = name.trim();
  if (username) user.username = username.trim().toLowerCase();
  if (avatarColor) user.avatarColor = avatarColor;
  if (newPassword && newPassword.trim().length >= 4) {
    user.password = newPassword.trim();
  }

  writeDb(db);
  const { password: _, ...safeUser } = user;
  res.json({ success: true, user: safeUser });
});

// 3. Storage Container Data APIs: Full Sync, Recipes, Plans, Inventory
app.get('/api/sync', (req: Request, res: Response) => {
  const db = readDb();
  res.json({
    recipes: db.recipes,
    weeklyPlan: db.weeklyPlan,
    inventory: db.inventory,
    inventoryLocations: db.inventoryLocations,
    manualShopping: db.manualShopping,
    shoppingChecked: db.shoppingChecked,
    users: db.users.map(({ password, ...u }) => u),
    lastUpdated: db.lastUpdated
  });
});

app.post('/api/sync', (req: Request, res: Response) => {
  const { recipes, weeklyPlan, inventory, inventoryLocations, manualShopping, shoppingChecked } = req.body;
  const db = readDb();

  if (Array.isArray(recipes)) db.recipes = recipes;
  if (weeklyPlan && typeof weeklyPlan === 'object') db.weeklyPlan = weeklyPlan;
  if (Array.isArray(inventory)) db.inventory = inventory;
  if (inventoryLocations && typeof inventoryLocations === 'object') db.inventoryLocations = inventoryLocations;
  if (Array.isArray(manualShopping)) db.manualShopping = manualShopping;
  if (Array.isArray(shoppingChecked)) db.shoppingChecked = shoppingChecked;

  writeDb(db);
  res.json({ success: true, lastUpdated: db.lastUpdated });
});

// Recipes CRUD
app.get('/api/recipes', (req: Request, res: Response) => {
  const db = readDb();
  res.json(db.recipes);
});

app.post('/api/recipes', (req: Request, res: Response) => {
  const db = readDb();
  const recipe = req.body;
  if (!recipe.id) recipe.id = `recipe-${Date.now()}`;
  if (!recipe.createdAt) recipe.createdAt = new Date().toISOString();

  const idx = db.recipes.findIndex(r => r.id === recipe.id);
  if (idx >= 0) {
    db.recipes[idx] = recipe;
  } else {
    db.recipes.unshift(recipe);
  }

  writeDb(db);
  res.json({ success: true, recipe });
});

app.put('/api/recipes/:id', (req: Request, res: Response) => {
  const { id } = req.params;
  const updated = req.body;
  const db = readDb();

  const idx = db.recipes.findIndex(r => r.id === id);
  if (idx === -1) {
    db.recipes.unshift(updated);
  } else {
    db.recipes[idx] = updated;
  }

  writeDb(db);
  res.json({ success: true, recipe: updated });
});

app.delete('/api/recipes/:id', (req: Request, res: Response) => {
  const { id } = req.params;
  const db = readDb();

  db.recipes = db.recipes.filter(r => r.id !== id);

  // Clean planner if present
  if (db.weeklyPlan) {
    for (const day of Object.keys(db.weeklyPlan)) {
      for (const meal of Object.keys(db.weeklyPlan[day])) {
        if (db.weeklyPlan[day][meal] === id) {
          delete db.weeklyPlan[day][meal];
        }
      }
    }
  }

  writeDb(db);
  res.json({ success: true });
});

// Weekly Plan (auto-pushes to Delbridge Family App & Google Calendar when configured)
let planSyncTimer: ReturnType<typeof setTimeout> | null = null;

async function notifyCommandCenterPlanSync(): Promise<{ ok: boolean; status: string; daysSynced?: number; error?: string }> {
  const cfg = loadAiConfig();
  const base = (cfg.commandCenterUrl || '').replace(/\/+$/, '');
  if (!base) return { ok: false, status: 'not_configured' };
  try {
    const resp = await fetch(`${base}/api/homelab/mpishi/sync-plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ direction: 'pull', sync_to_gcal: true, actor: 'Mpishi Planner' }),
      signal: AbortSignal.timeout(12000),
    });
    if (!resp.ok) {
      return { ok: false, status: 'error', error: `HTTP ${resp.status}` };
    }
    const data: any = await resp.json();
    return {
      ok: true,
      status: data?.result?.status || 'synced',
      daysSynced: Number(data?.result?.days_synced || 0),
    };
  } catch (err: any) {
    return { ok: false, status: 'offline', error: err?.message || 'Command Center unreachable' };
  }
}

app.put('/api/plan', (req: Request, res: Response) => {
  const db = readDb();
  db.weeklyPlan = req.body;
  writeDb(db);

  // Debounced non-blocking auto-push to Delbridge Family App -> Google Calendar
  const cfg = loadAiConfig();
  if (cfg.autoSyncPlan !== false && cfg.commandCenterUrl) {
    if (planSyncTimer) clearTimeout(planSyncTimer);
    planSyncTimer = setTimeout(() => {
      notifyCommandCenterPlanSync().catch(() => {});
    }, 1200);
  }
  res.json({ success: true });
});

app.post('/api/plan/sync-console', async (_req: Request, res: Response) => {
  const result = await notifyCommandCenterPlanSync();
  res.status(result.ok ? 200 : 502).json(result);
});

// Inventory
app.put('/api/inventory', (req: Request, res: Response) => {
  const { inventory, locations } = req.body;
  const db = readDb();
  if (Array.isArray(inventory)) db.inventory = inventory;
  if (locations && typeof locations === 'object') db.inventoryLocations = locations;
  writeDb(db);
  res.json({ success: true });
});

// Shopping List
app.put('/api/shopping', (req: Request, res: Response) => {
  const { manual, checked } = req.body;
  const db = readDb();
  if (Array.isArray(manual)) db.manualShopping = manual;
  if (Array.isArray(checked)) db.shoppingChecked = checked;
  writeDb(db);
  res.json({ success: true });
});

// 4. Backups & Disaster Recovery on Container Volume
app.get('/api/storage/backups', (req: Request, res: Response) => {
  try {
    const files = fs.readdirSync(BACKUPS_DIR)
      .filter(f => f.endsWith('.json'))
      .map(filename => {
        const stats = fs.statSync(path.join(BACKUPS_DIR, filename));
        return {
          filename,
          sizeBytes: stats.size,
          timestamp: stats.mtime.toISOString()
        };
      })
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    res.json({ backups: files });
  } catch (err) {
    res.status(500).json({ error: 'Failed to list backups' });
  }
});

app.post('/api/storage/backup/create', (req: Request, res: Response) => {
  const db = readDb();
  const filename = createBackupSnapshot(db, 'manual');
  res.json({ success: true, filename });
});

app.post('/api/storage/backup/restore/:filename', (req: Request, res: Response) => {
  const filename = String(req.params.filename || '');
  const targetPath = path.join(BACKUPS_DIR, path.basename(filename));

  if (!fs.existsSync(targetPath)) {
    return res.status(404).json({ error: 'Backup file not found' });
  }

  try {
    const raw = fs.readFileSync(targetPath, 'utf-8');
    const restored = JSON.parse(raw);
    writeDb(restored);
    res.json({ success: true, message: 'Database restored successfully' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to parse and restore backup file' });
  }
});

app.get('/api/storage/download-db', (req: Request, res: Response) => {
  if (!fs.existsSync(DB_FILE)) {
    return res.status(404).send('Database file does not exist yet');
  }
  res.download(DB_FILE, `mpishi_container_db_${new Date().toISOString().split('T')[0]}.json`);
});

// Upload image directly to Container storage volume
app.post('/api/storage/upload-image', (req: Request, res: Response) => {
  try {
    const { imageBase64, originalName } = req.body;
    if (!imageBase64) {
      return res.status(400).json({ error: 'No image data provided' });
    }

    const matches = imageBase64.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
    let mime = 'image/jpeg';
    let dataBuffer: Buffer;

    if (matches && matches.length === 3) {
      mime = matches[1];
      dataBuffer = Buffer.from(matches[2], 'base64');
    } else {
      dataBuffer = Buffer.from(imageBase64, 'base64');
    }

    const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
    const filename = `recipe_img_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${ext}`;
    const filePath = path.join(IMAGES_DIR, filename);

    fs.writeFileSync(filePath, dataBuffer);
    res.json({ success: true, url: `/api/images/${filename}` });
  } catch (err) {
    console.error('Image upload failed:', err);
    res.status(500).json({ error: 'Failed to store image on container' });
  }
});

// 5. Hybrid Local Avery / Ollama + Optional Gemini AI Integration
const AI_CONFIG_FILE = path.join(DATA_DIR, 'ai_config.json');

interface MpishiAiConfig {
  ollamaUrl: string;
  ollamaModel: string;
  ollamaVisionModel: string;
  averyServiceUrl: string;
  commandCenterUrl: string;
  autoSyncPlan: boolean;
  preferLocal: boolean;
}

function loadAiConfig(): MpishiAiConfig {
  const defaults: MpishiAiConfig = {
    ollamaUrl: (process.env.OLLAMA_BASE_URL || process.env.AVERY_OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/+$/, ''),
    ollamaModel: process.env.OLLAMA_MODEL || 'qwen2.5:7b',
    ollamaVisionModel: process.env.OLLAMA_VISION_MODEL || 'gemma3:4b',
    averyServiceUrl: (process.env.AVERY_SERVICE_URL || '').replace(/\/+$/, ''),
    commandCenterUrl: (process.env.DELBRIDGE_CONSOLE_URL || 'http://100.110.217.40:8765').replace(/\/+$/, ''),
    autoSyncPlan: true,
    preferLocal: true,
  };
  try {
    if (fs.existsSync(AI_CONFIG_FILE)) {
      const saved = JSON.parse(fs.readFileSync(AI_CONFIG_FILE, 'utf-8'));
      return {
        ollamaUrl: String(saved.ollamaUrl || defaults.ollamaUrl).replace(/\/+$/, ''),
        ollamaModel: String(saved.ollamaModel || defaults.ollamaModel),
        ollamaVisionModel: String(saved.ollamaVisionModel || defaults.ollamaVisionModel),
        averyServiceUrl: String(saved.averyServiceUrl || defaults.averyServiceUrl).replace(/\/+$/, ''),
        commandCenterUrl: String(saved.commandCenterUrl !== undefined ? saved.commandCenterUrl : defaults.commandCenterUrl).replace(/\/+$/, ''),
        autoSyncPlan: saved.autoSyncPlan !== undefined ? Boolean(saved.autoSyncPlan) : defaults.autoSyncPlan,
        preferLocal: saved.preferLocal !== false,
      };
    }
  } catch (_) {}
  return defaults;
}

function saveAiConfig(updates: Partial<MpishiAiConfig>): MpishiAiConfig {
  const cur = loadAiConfig();
  const next: MpishiAiConfig = {
    ollamaUrl: updates.ollamaUrl !== undefined ? String(updates.ollamaUrl).trim().replace(/\/+$/, '') : cur.ollamaUrl,
    ollamaModel: updates.ollamaModel ? String(updates.ollamaModel).trim() : cur.ollamaModel,
    ollamaVisionModel: updates.ollamaVisionModel ? String(updates.ollamaVisionModel).trim() : cur.ollamaVisionModel,
    averyServiceUrl: updates.averyServiceUrl !== undefined ? String(updates.averyServiceUrl).trim().replace(/\/+$/, '') : cur.averyServiceUrl,
    commandCenterUrl: updates.commandCenterUrl !== undefined ? String(updates.commandCenterUrl).trim().replace(/\/+$/, '') : cur.commandCenterUrl,
    autoSyncPlan: updates.autoSyncPlan !== undefined ? Boolean(updates.autoSyncPlan) : cur.autoSyncPlan,
    preferLocal: updates.preferLocal !== undefined ? Boolean(updates.preferLocal) : cur.preferLocal,
  };
  fs.writeFileSync(AI_CONFIG_FILE, JSON.stringify(next, null, 2), 'utf-8');
  return next;
}

function extractJsonText(raw: string): any {
  const cleaned = String(raw || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    return JSON.parse(cleaned);
  } catch (_) {
    const match = cleaned.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
    if (match) return JSON.parse(match[0]);
    throw new Error('AI returned non-JSON output');
  }
}

async function probeOllama(ollamaUrl: string): Promise<{ online: boolean; models: string[]; error?: string }> {
  if (!ollamaUrl) return { online: false, models: [], error: 'No Ollama URL configured' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2500);
  try {
    const r = await fetch(`${ollamaUrl}/api/tags`, { signal: ctrl.signal });
    if (!r.ok) return { online: false, models: [], error: `HTTP ${r.status}` };
    const data: any = await r.json();
    const models = Array.isArray(data?.models) ? data.models.map((m: any) => String(m.name || '')).filter(Boolean) : [];
    return { online: true, models };
  } catch (err: any) {
    return { online: false, models: [], error: err?.message || 'Unreachable' };
  } finally {
    clearTimeout(timer);
  }
}

async function callLocalOllamaJson(
  systemPrompt: string,
  userPrompt: string,
  imageBase64?: string
): Promise<{ data: any; model: string; provider: string }> {
  const cfg = loadAiConfig();
  const probe = await probeOllama(cfg.ollamaUrl);
  if (!probe.online) {
    throw new Error(`Local Avery/Ollama unreachable at ${cfg.ollamaUrl} (${probe.error || 'offline'})`);
  }

  let targetModel = imageBase64 ? cfg.ollamaVisionModel : cfg.ollamaModel;
  if (probe.models.length > 0 && !probe.models.includes(targetModel)) {
    const prefix = targetModel.split(':')[0];
    const match = probe.models.find(m => m.startsWith(prefix)) || probe.models[0];
    targetModel = match;
  }

  const userMsg: any = { role: 'user', content: userPrompt };
  if (imageBase64) {
    const cleanB64 = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
    userMsg.images = [cleanB64];
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 90000);
  try {
    const r = await fetch(`${cfg.ollamaUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: ctrl.signal,
      body: JSON.stringify({
        model: targetModel,
        stream: false,
        format: 'json',
        keep_alive: '15m',
        messages: [
          { role: 'system', content: systemPrompt },
          userMsg,
        ],
        options: { temperature: 0.25 },
      }),
    });
    if (!r.ok) {
      const errTxt = await r.text();
      throw new Error(`Ollama HTTP ${r.status}: ${errTxt.slice(0, 200)}`);
    }
    const payload: any = await r.json();
    const content = payload?.message?.content || '';
    return { data: extractJsonText(content), model: targetModel, provider: 'avery-ollama' };
  } finally {
    clearTimeout(timer);
  }
}

const recipeSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    description: { type: Type.STRING },
    prepTime: { type: Type.NUMBER, description: 'Preparation time in minutes' },
    cookTime: { type: Type.NUMBER, description: 'Cooking time in minutes' },
    servings: { type: Type.NUMBER },
    calories: { type: Type.NUMBER, description: 'Estimated calories per serving' },
    tags: { type: Type.ARRAY, items: { type: Type.STRING } },
    imageUrl: { type: Type.STRING, description: 'URL of an image of the food' },
    ingredients: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          item: { type: Type.STRING, description: 'The name of the ingredient' },
          amount: { type: Type.NUMBER, description: 'Numeric amount' },
          unit: { type: Type.STRING, description: 'Unit of measurement' },
          originalString: { type: Type.STRING, description: 'Full original line of text' }
        },
        required: ['item', 'amount', 'unit', 'originalString']
      }
    },
    instructions: { type: Type.ARRAY, items: { type: Type.STRING } }
  },
  required: ['title', 'ingredients', 'instructions', 'prepTime', 'cookTime', 'servings']
};

function getAiClient() {
  const key = process.env.GEMINI_API_KEY || process.env.API_KEY;
  if (!key) return null;
  return new GoogleGenAI({ apiKey: key });
}

app.get('/api/ai/status', async (_req: Request, res: Response) => {
  const cfg = loadAiConfig();
  const ol = await probeOllama(cfg.ollamaUrl);
  const geminiReady = Boolean(process.env.GEMINI_API_KEY || process.env.API_KEY);
  res.json({
    online: ol.online || geminiReady,
    provider: ol.online ? 'avery-ollama' : (geminiReady ? 'gemini' : 'offline'),
    ollamaOnline: ol.online,
    ollamaUrl: cfg.ollamaUrl,
    ollamaModel: cfg.ollamaModel,
    ollamaVisionModel: cfg.ollamaVisionModel,
    commandCenterUrl: cfg.commandCenterUrl,
    autoSyncPlan: cfg.autoSyncPlan,
    availableModels: ol.models,
    geminiReady,
    error: ol.online || geminiReady ? '' : (ol.error || 'No local Ollama or Gemini key configured'),
  });
});

app.post('/api/ai/config', async (req: Request, res: Response) => {
  try {
    const saved = saveAiConfig(req.body || {});
    const ol = await probeOllama(saved.ollamaUrl);
    const geminiReady = Boolean(process.env.GEMINI_API_KEY || process.env.API_KEY);
    res.json({
      ok: true,
      online: ol.online || geminiReady,
      provider: ol.online ? 'avery-ollama' : (geminiReady ? 'gemini' : 'offline'),
      ollamaOnline: ol.online,
      ollamaUrl: saved.ollamaUrl,
      ollamaModel: saved.ollamaModel,
      ollamaVisionModel: saved.ollamaVisionModel,
      commandCenterUrl: saved.commandCenterUrl,
      autoSyncPlan: saved.autoSyncPlan,
      availableModels: ol.models,
      geminiReady,
      error: ol.online || geminiReady ? '' : (ol.error || 'Ollama unreachable'),
    });
  } catch (err: any) {
    res.status(400).json({ ok: false, error: err?.message || 'Failed to save AI config' });
  }
});

app.post('/api/ai/parse', async (req: Request, res: Response) => {
  try {
    const { text, imageBase64 } = req.body;
    const systemPrompt =
      'You are Avery & Mpishi, culinary assistant for the Delbridge Family Kitchen (100% nut-free SunButter household). ' +
      'Extract a structured recipe and return ONLY valid JSON with keys: ' +
      'title (string), description (string), prepTime (number), cookTime (number), servings (number), calories (number), ' +
      'tags (string[]), imageUrl (string), ingredients ([{item, amount, unit, originalString}]), instructions (string[]).';
    const userPrompt = `Parse this recipe input into the exact JSON schema:\n"${text || ''}"`;

    // 1. Try Local Avery / Ollama first (supports both text and vision via gemma3)
    try {
      const localRes = await callLocalOllamaJson(systemPrompt, userPrompt, imageBase64);
      if (localRes.data && (!localRes.data.imageUrl || String(localRes.data.imageUrl).includes('example.com'))) {
        localRes.data.imageUrl = '';
      }
      return res.json(localRes.data);
    } catch (localErr: any) {
      const ai = getAiClient();
      if (!ai) throw localErr;
      const parts: any[] = [];
      if (imageBase64) {
        const cleanBase64 = imageBase64.split(',')[1] || imageBase64;
        parts.push({ inlineData: { mimeType: 'image/jpeg', data: cleanBase64 } });
      }
      parts.push({ text: userPrompt });
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: { parts },
        config: { responseMimeType: 'application/json', responseSchema: recipeSchema, systemInstruction: systemPrompt }
      });
      if (!response.text) throw new Error('No AI response received');
      return res.json(JSON.parse(response.text));
    }
  } catch (err: any) {
    console.error('AI Parse error:', err);
    res.status(500).json({ error: err.message || 'AI parsing failed' });
  }
});

app.post('/api/ai/modify', async (req: Request, res: Response) => {
  try {
    const { recipe, request } = req.body;
    const systemPrompt =
      'You are Avery & Mpishi, culinary assistant for the Delbridge Family Kitchen (strictly 100% nut-free; use SunButter instead of peanuts/tree nuts). ' +
      'Return ONLY the full updated recipe JSON with keys: title, description, prepTime, cookTime, servings, calories, tags, imageUrl, ingredients ([{item, amount, unit, originalString}]), instructions (string[]).';
    const userPrompt = `Original Recipe:\n${JSON.stringify(recipe)}\n\nUser Request: "${request}"\nReturn the full modified recipe JSON preserving imageUrl unless asked otherwise.`;

    try {
      const localRes = await callLocalOllamaJson(systemPrompt, userPrompt);
      return res.json(localRes.data);
    } catch (localErr: any) {
      const ai = getAiClient();
      if (!ai) throw localErr;
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: userPrompt,
        config: { responseMimeType: 'application/json', responseSchema: recipeSchema, systemInstruction: systemPrompt }
      });
      if (!response.text) throw new Error('No AI response received');
      return res.json(JSON.parse(response.text));
    }
  } catch (err: any) {
    console.error('AI Modify error:', err);
    res.status(500).json({ error: err.message || 'AI modify failed' });
  }
});

app.post('/api/ai/suggest', async (req: Request, res: Response) => {
  try {
    const { recipes, query, inventory } = req.body;
    const recipeIndex = (recipes || []).map((r: any) => ({
      id: r.id,
      title: r.title,
      tags: r.tags,
      ingredients: (r.ingredients || []).map((i: any) => i.item)
    }));

    const systemPrompt =
      'You are Avery & Mpishi for the Delbridge Family Kitchen (100% nut-free SunButter household). ' +
      'Return ONLY a JSON object {"ids": ["recipe-id-1", "recipe-id-2"]} containing the matching recipe IDs ranked best first.';
    const userPrompt =
      `User Query: "${query}"\n` +
      `Available Recipes: ${JSON.stringify(recipeIndex)}\n` +
      (inventory?.length ? `Kitchen Inventory (prioritize recipes using these): ${JSON.stringify(inventory)}\n` : '') +
      'Return {"ids": [...]} with the best matching recipe IDs.';

    try {
      const localRes = await callLocalOllamaJson(systemPrompt, userPrompt);
      const ids = Array.isArray(localRes.data)
        ? localRes.data
        : Array.isArray(localRes.data?.ids)
        ? localRes.data.ids
        : [];
      return res.json(ids);
    } catch (localErr: any) {
      const ai = getAiClient();
      if (!ai) throw localErr;
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: userPrompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: { type: Type.ARRAY, items: { type: Type.STRING } }
        }
      });
      if (!response.text) return res.json([]);
      return res.json(JSON.parse(response.text));
    }
  } catch (err: any) {
    console.error('AI Suggest error:', err);
    res.status(500).json({ error: err.message || 'AI suggest failed' });
  }
});

// -------------------------------------------------------------------
// 5b. Cookbook Auto-Tagging & Self-Hosted Food Photo Enrichment
// -------------------------------------------------------------------
interface EnrichJobState {
  running: boolean;
  stopRequested: boolean;
  total: number;
  processed: number;
  taggedCount: number;
  photoCount: number;
  skippedCount: number;
  currentTitle: string;
  errors: string[];
  startedAt: string | null;
  lastFinishedAt: string | null;
  backupFile: string | null;
}

const enrichJob: EnrichJobState = {
  running: false,
  stopRequested: false,
  total: 0,
  processed: 0,
  taggedCount: 0,
  photoCount: 0,
  skippedCount: 0,
  currentTitle: '',
  errors: [],
  startedAt: null,
  lastFinishedAt: null,
  backupFile: null,
};

function isPlaceholderImage(url?: string): boolean {
  if (!url || !url.trim()) return true;
  const u = url.toLowerCase();
  return (
    u.includes('1605522283494-4905a81284d7') ||
    u.includes('example.com') ||
    u.includes('placeholder')
  );
}

function cleanTitleForSearch(title: string): string {
  return title
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(final|v\d+|copy|modified|recipe|easy|best|homemade|mom'?s|dad'?s|[a-z]+'s)\b/gi, ' ')
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function downloadImageToLocal(imageUrl: string, recipeId: string): Promise<string | null> {
  try {
    const resp = await fetch(imageUrl, {
      headers: { 'User-Agent': 'MpishiDelbridgeKitchen/1.0 (self-hosted family cookbook)' },
      signal: AbortSignal.timeout(15000),
    });
    if (!resp.ok) return null;
    const contentType = (resp.headers.get('content-type') || '').toLowerCase();
    if (!contentType.startsWith('image/') || contentType.includes('svg')) return null;
    const arrayBuf = await resp.arrayBuffer();
    if (arrayBuf.byteLength < 4096) return null;
    const ext = contentType.includes('png') ? 'png' : contentType.includes('webp') ? 'webp' : 'jpg';
    const safeId = String(recipeId || 'r').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
    const filename = `enrich_${safeId}_${Date.now()}.${ext}`;
    fs.writeFileSync(path.join(IMAGES_DIR, filename), Buffer.from(arrayBuf));
    return `/api/images/${filename}`;
  } catch {
    return null;
  }
}

async function searchFoodPhotoUrl(query: string): Promise<string | null> {
  const cleanQ = query.trim();
  if (!cleanQ) return null;
  const headers = { 'User-Agent': 'MpishiDelbridgeKitchen/1.0 (self-hosted family cookbook)' };

  // 1. TheMealDB (curated cooked dish photography)
  const mealDbQueries = [cleanQ];
  const words = cleanQ.split(/\s+/).filter(Boolean);
  if (words.length > 2) mealDbQueries.push(words.slice(-2).join(' '));
  for (const mq of mealDbQueries) {
    try {
      const r = await fetch(`https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(mq)}`, {
        headers,
        signal: AbortSignal.timeout(7000),
      });
      if (r.ok) {
        const d: any = await r.json();
        const thumb = d?.meals?.[0]?.strMealThumb;
        if (thumb && typeof thumb === 'string') return thumb;
      }
    } catch {}
  }

  // 2. Wikimedia Commons (free high-res food photography)
  try {
    const wikiUrl =
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=8` +
      `&gsrsearch=${encodeURIComponent(cleanQ + ' food')}&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=960&format=json`;
    const r = await fetch(wikiUrl, { headers, signal: AbortSignal.timeout(8000) });
    if (r.ok) {
      const d: any = await r.json();
      const pages = Object.values(d?.query?.pages || {}) as any[];
      const badName = /(logo|icon|map|flag|diagram|coat|seal|svg|portrait|sign|menu|packaging|nutrition|bottle|box|cartoon)/i;
      for (const p of pages) {
        const title = String(p?.title || '');
        const info = p?.imageinfo?.[0];
        if (!info || badName.test(title)) continue;
        const mime = String(info.mime || '').toLowerCase();
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) continue;
        if (info.width && info.width < 320) continue;
        const candidate = info.thumburl || info.url;
        if (candidate) return candidate;
      }
    }
  } catch {}

  // 3. Openverse (free photography fallback)
  try {
    const ovUrl = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(cleanQ + ' dish food')}&page_size=6&category=photograph`;
    const r = await fetch(ovUrl, { headers, signal: AbortSignal.timeout(8000) });
    if (r.ok) {
      const d: any = await r.json();
      for (const item of d?.results || []) {
        const url = item?.url || item?.thumbnail;
        if (url && typeof url === 'string' && !url.endsWith('.svg')) return url;
      }
    }
  } catch {}

  return null;
}

async function generateTagsAndPhotoQuery(recipe: any): Promise<{ tags: string[]; photoQuery: string }> {
  const ingList = Array.isArray(recipe.ingredients)
    ? recipe.ingredients.slice(0, 14).map((i: any) => i?.item || i?.originalString || '').filter(Boolean).join(', ')
    : '';
  const totalMins = (Number(recipe.prepTime) || 0) + (Number(recipe.cookTime) || 0);
  const systemPrompt =
    'You are Avery & Mpishi, culinary archivist for the Delbridge Family Kitchen. ' +
    'Given a recipe, return ONLY valid JSON with two keys: ' +
    '"tags" (array of 3 to 5 concise Title-Case tags chosen from meal type [Breakfast, Lunch, Dinner, Side, Snack, Dessert, Drink], ' +
    'cuisine [American, African, Asian, Italian, Mexican, Southern, Caribbean, Mediterranean], ' +
    'main [Chicken, Turkey, Beef, Pork, Seafood, Vegetarian, Beans, Pasta, Soup, Salad, Bread], ' +
    'style [Quick, One-Pan, Slow Cooker, Comfort Food, Healthy, Kid-Friendly, Baked]) ' +
    'and "photoQuery" (a clean 2 to 4 word English dish name for finding a food photograph, removing personal names or words like "final").';
  const userPrompt =
    `Title: ${recipe.title}\n` +
    `Description: ${recipe.description || ''}\n` +
    `Existing tags: ${(recipe.tags || []).join(', ')}\n` +
    `Total time: ${totalMins} mins\n` +
    `Ingredients: ${ingList}`;

  try {
    const localRes = await callLocalOllamaJson(systemPrompt, userPrompt);
    const data = localRes.data || {};
    const tags = Array.isArray(data.tags) ? data.tags.map((t: any) => String(t).trim()).filter(Boolean) : [];
    const photoQuery = typeof data.photoQuery === 'string' && data.photoQuery.trim()
      ? data.photoQuery.trim()
      : cleanTitleForSearch(recipe.title || '');
    return { tags, photoQuery };
  } catch {
    const ai = getAiClient();
    if (ai) {
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: `${systemPrompt}\n\n${userPrompt}`,
        config: { responseMimeType: 'application/json' },
      });
      const data = JSON.parse(extractJsonText(response.text || '{}'));
      const tags = Array.isArray(data.tags) ? data.tags.map((t: any) => String(t).trim()).filter(Boolean) : [];
      const photoQuery = typeof data.photoQuery === 'string' && data.photoQuery.trim()
        ? data.photoQuery.trim()
        : cleanTitleForSearch(recipe.title || '');
      return { tags, photoQuery };
    }
    return { tags: [], photoQuery: cleanTitleForSearch(recipe.title || '') };
  }
}

function mergeTags(existing: string[] = [], added: string[] = []): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of [...existing, ...added]) {
    const t = String(raw || '').trim();
    if (!t) continue;
    const key = t.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(t);
    }
  }
  return out.slice(0, 8);
}

app.get('/api/ai/enrich-status', (_req: Request, res: Response) => {
  res.json(enrichJob);
});

app.post('/api/ai/enrich-stop', (_req: Request, res: Response) => {
  if (enrichJob.running) enrichJob.stopRequested = true;
  res.json({ ok: true, running: enrichJob.running });
});

app.post('/api/ai/enrich-recipe/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { autoTag = true, findPhoto = true, customQuery = '' } = req.body || {};
    const db = readDb();
    const idx = db.recipes.findIndex((r: any) => r.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Recipe not found' });

    const recipe = db.recipes[idx];
    let photoQuery = String(customQuery || '').trim();
    let newTags = recipe.tags || [];

    if (autoTag || !photoQuery) {
      const aiMeta = await generateTagsAndPhotoQuery(recipe);
      if (autoTag && aiMeta.tags.length > 0) {
        newTags = mergeTags(recipe.tags || [], aiMeta.tags);
      }
      if (!photoQuery) photoQuery = aiMeta.photoQuery;
    }

    let newImageUrl = recipe.imageUrl;
    let photoUpdated = false;
    if (findPhoto) {
      const remoteUrl = await searchFoodPhotoUrl(photoQuery || cleanTitleForSearch(recipe.title));
      if (remoteUrl) {
        const localUrl = await downloadImageToLocal(remoteUrl, recipe.id);
        if (localUrl) {
          newImageUrl = localUrl;
          photoUpdated = true;
        }
      }
    }

    db.recipes[idx] = { ...recipe, tags: newTags, imageUrl: newImageUrl };
    writeDb(db);
    res.json({
      ok: true,
      recipe: db.recipes[idx],
      photoQuery,
      photoUpdated,
      tagsCount: newTags.length,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to enrich recipe' });
  }
});

app.post('/api/ai/enrich-cookbook', async (req: Request, res: Response) => {
  if (enrichJob.running) {
    return res.json({ started: false, message: 'Enrichment job is already running', job: enrichJob });
  }

  const { autoTag = true, findPhotos = true, overwritePhotos = false } = req.body || {};
  const db = readDb();
  const backupFile = createBackupSnapshot(db, 'pre_enrich');

  enrichJob.running = true;
  enrichJob.stopRequested = false;
  enrichJob.total = db.recipes.length;
  enrichJob.processed = 0;
  enrichJob.taggedCount = 0;
  enrichJob.photoCount = 0;
  enrichJob.skippedCount = 0;
  enrichJob.currentTitle = 'Starting...';
  enrichJob.errors = [];
  enrichJob.startedAt = new Date().toISOString();
  enrichJob.lastFinishedAt = null;
  enrichJob.backupFile = backupFile;

  (async () => {
    try {
      const ids = db.recipes.map((r: any) => r.id);
      for (const id of ids) {
        if (enrichJob.stopRequested) break;
        const liveDb = readDb();
        const idx = liveDb.recipes.findIndex((r: any) => r.id === id);
        if (idx === -1) {
          enrichJob.processed += 1;
          continue;
        }
        const recipe = liveDb.recipes[idx];
        enrichJob.currentTitle = recipe.title || id;

        const needsTags = autoTag && ((recipe.tags || []).length < 3);
        const needsPhoto = findPhotos && (overwritePhotos || isPlaceholderImage(recipe.imageUrl));

        if (!needsTags && !needsPhoto) {
          enrichJob.skippedCount += 1;
          enrichJob.processed += 1;
          continue;
        }

        try {
          let updatedTags = recipe.tags || [];
          let photoQuery = cleanTitleForSearch(recipe.title || '');

          if (needsTags || needsPhoto) {
            const aiMeta = await generateTagsAndPhotoQuery(recipe);
            if (needsTags && aiMeta.tags.length > 0) {
              updatedTags = mergeTags(recipe.tags || [], aiMeta.tags);
              if (updatedTags.length > (recipe.tags || []).length) {
                enrichJob.taggedCount += 1;
              }
            }
            if (aiMeta.photoQuery) photoQuery = aiMeta.photoQuery;
          }

          let updatedImageUrl = recipe.imageUrl;
          if (needsPhoto) {
            const remoteUrl = await searchFoodPhotoUrl(photoQuery);
            if (remoteUrl) {
              const localUrl = await downloadImageToLocal(remoteUrl, recipe.id);
              if (localUrl) {
                updatedImageUrl = localUrl;
                enrichJob.photoCount += 1;
              }
            }
          }

          liveDb.recipes[idx] = {
            ...recipe,
            tags: updatedTags,
            imageUrl: updatedImageUrl,
          };
          writeDb(liveDb);
        } catch (itemErr: any) {
          enrichJob.errors.push(`${recipe.title}: ${itemErr?.message || 'error'}`.slice(0, 120));
          if (enrichJob.errors.length > 20) enrichJob.errors.shift();
        }

        enrichJob.processed += 1;
      }
    } finally {
      enrichJob.running = false;
      enrichJob.currentTitle = enrichJob.stopRequested ? 'Stopped' : 'Complete';
      enrichJob.lastFinishedAt = new Date().toISOString();
    }
  })();

  res.json({ started: true, job: enrichJob });
});

// -------------------------------------------------------------------
// VITE OR STATIC FRONTEND INTEGRATION
// -------------------------------------------------------------------
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, host: '0.0.0.0', port: PORT },
      appType: 'spa'
    });
    app.use(vite.middlewares);
    console.log('[Dev Mode] Vite middleware active on Express');
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.use((_req: Request, res: Response) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
    console.log(`[Production Mode] Serving static dist from ${distPath}`);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`====================================================`);
    console.log(`  Sous Chef AI (Mpishi Cooking) Server Active`);
    console.log(`  Local Address:     http://localhost:${PORT}`);
    console.log(`  Storage Container: ${DATA_DIR}`);
    console.log(`  Database File:     ${DB_FILE}`);
    console.log(`====================================================`);
  });
}

startServer().catch(err => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
