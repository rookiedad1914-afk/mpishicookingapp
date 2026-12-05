import React, { useState, useEffect } from 'react';
import { AlertCircle, ArrowRight, Lock, ChefHat, User, ShieldCheck } from 'lucide-react';
import BrandLogo from './BrandLogo';
import { UserProfile } from '../types';
import * as storage from '../services/storageService';

interface LoginScreenProps {
  onLogin: (username: string, password: string) => Promise<boolean>;
}

const LoginScreen: React.FC<LoginScreenProps> = ({ onLogin }) => {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    storage.fetchUsers().then(fetched => {
      setUsers(fetched);
      if (fetched.length > 0) {
        setSelectedUser(fetched[0]);
        setUsername(fetched[0].username);
      }
    });
  }, []);

  const handleSelectUser = (user: UserProfile) => {
    setSelectedUser(user);
    setUsername(user.username);
    setPassword('');
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    
    try {
      const targetUser = username || selectedUser?.username || 'chef1';
      const success = await onLogin(targetUser, password);
      if (!success) {
        setError("Incorrect passcode or username.");
      }
    } catch (err) {
      setError("An unexpected error occurred connecting to the container.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F2EA] flex flex-col items-center justify-center p-4">
      <div className="max-w-md w-full">
        
        {/* Logo Section */}
        <div className="text-center mb-8 animate-in fade-in zoom-in duration-500">
          <div className="bg-[#FDFBF7] w-24 h-24 rounded-3xl flex items-center justify-center mx-auto mb-4 shadow-sm border border-[#D8CFC0]">
            <BrandLogo size="large" />
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#1C1915] tracking-tight mb-1">Mpishi Kitchen</h1>
          <p className="text-[#5C564E] text-sm">Delbridge Family Cookbook • Powered by Local Avery AI</p>
        </div>

        {/* Login Card */}
        <div className="bg-[#FDFBF7] rounded-3xl shadow-sm border border-[#D8CFC0] overflow-hidden">
          <div className="p-6 sm:p-8">
            <h2 className="font-display text-xl font-semibold text-[#1C1915] mb-1 text-center">
              Kitchen sign in
            </h2>
            <p className="text-[#5C564E] text-center mb-6 text-xs">
              Select your chef profile to unlock the family cookbook
            </p>

            {/* 2-User Switcher Buttons */}
            {users.length > 0 && (
              <div className="grid grid-cols-2 gap-3 mb-6">
                {users.map(u => {
                  const isChosen = (selectedUser?.id === u.id);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => handleSelectUser(u)}
                      className={`p-3 rounded-2xl border text-left transition-all flex items-center gap-3 ${
                        isChosen
                          ? 'border-[#1D3B2A] bg-[#1D3B2A]/5 shadow-sm'
                          : 'border-[#D8CFC0] bg-[#F6F2EA]/60 hover:bg-[#EDE6D8]'
                      }`}
                    >
                      <div 
                        className="w-10 h-10 rounded-xl flex items-center justify-center text-white font-bold text-base shrink-0"
                        style={{ backgroundColor: u.avatarColor || '#C4622D' }}
                      >
                        {u.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-xs text-[#1C1915] truncate">{u.name}</div>
                        <div className="text-[11px] text-[#5C564E] capitalize">{u.role}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#5C564E] mb-1">Username</label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5C564E]" />
                  <input 
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. chef1"
                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-[#D8CFC0] rounded-xl focus:ring-2 focus:ring-[#1D3B2A]/25 focus:border-[#1D3B2A] outline-none transition-all font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5C564E] mb-1">Passcode</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5C564E]" />
                  <input 
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password..."
                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-[#D8CFC0] rounded-xl focus:ring-2 focus:ring-[#1D3B2A]/25 focus:border-[#1D3B2A] outline-none transition-all"
                    autoFocus
                  />
                </div>
              </div>

              <button 
                type="submit"
                disabled={isLoading || !password}
                className="w-full bg-[#1D3B2A] text-[#FDFBF7] font-semibold py-3.5 rounded-xl hover:bg-[#2D6A4F] transition-all transform active:scale-[0.98] flex items-center justify-center gap-2 disabled:bg-[#D8CFC0] disabled:text-[#5C564E] disabled:cursor-not-allowed text-sm"
              >
                {isLoading ? 'Verifying...' : 'Enter Kitchen'}
                {!isLoading && <ArrowRight className="w-4 h-4" />}
              </button>
            </form>

            {error && (
              <div className="mt-4 flex items-start gap-2.5 p-3 bg-red-50 text-red-700 rounded-xl border border-red-200 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="font-medium">{error}</span>
              </div>
            )}

            <div className="mt-5 p-3 bg-[#F6F2EA] border border-[#D8CFC0] rounded-xl text-[11px] text-[#5C564E] space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-[#1C1915]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#1D3B2A]" />
                Default credentials
              </div>
              <div>Head Chef (Admin): <code className="bg-[#FDFBF7] px-1.5 py-0.5 rounded border border-[#D8CFC0] font-mono text-[#1C1915]">Mpishi4me!</code></div>
              <div>Sous Chef: <code className="bg-[#FDFBF7] px-1.5 py-0.5 rounded border border-[#D8CFC0] font-mono text-[#1C1915]">Cooking123!</code></div>
            </div>
          </div>
          
          <div className="bg-[#EDE6D8]/70 p-3.5 text-center border-t border-[#D8CFC0]">
            <p className="text-[11px] text-[#5C564E] font-medium">Delbridge Homelab LXC • Local Avery AI • 100% Nut-Free</p>
          </div>
        </div>

      </div>
    </div>
  );
};

export default LoginScreen;