
import React, { useMemo } from 'react';
import { WeeklyPlan, Recipe, DAYS_OF_WEEK, DINING_OUT_ID } from '../types';
import { Calendar, ChevronRight, Utensils, Coffee, Moon, Store, PenTool } from 'lucide-react';

interface TodaysMenuProps {
  plan: WeeklyPlan;
  recipes: Recipe[];
  onRecipeClick: (id: string) => void;
  onGoToPlanner: () => void;
}

const TodaysMenu: React.FC<TodaysMenuProps> = ({ plan, recipes, onRecipeClick, onGoToPlanner }) => {
  const today = useMemo(() => {
    return new Date().toLocaleDateString('en-US', { weekday: 'long' });
  }, []);

  // Validate if today is a supported DayOfWeek
  const isValidDay = DAYS_OF_WEEK.includes(today as any);
  const todaysMeals = isValidDay ? plan[today] : null;
  const hasMeals = todaysMeals && Object.keys(todaysMeals).length > 0;

  const getRecipe = (id: string) => recipes.find(r => r.id === id);

  const MealCard = ({ type, recipeId, icon: Icon }: { type: string, recipeId: string, icon: any }) => {
    // 1. Dining Out Case
    if (recipeId === DINING_OUT_ID) {
      return (
        <div className="flex items-center gap-3 p-3 bg-blue-50 border border-blue-100 rounded-xl shadow-sm cursor-default">
           <div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center shrink-0">
              <Store className="w-6 h-6 text-blue-500" />
           </div>
           <div className="flex-1 min-w-0">
             <div className="flex items-center gap-2 mb-0.5">
               <Icon className="w-3 h-3 text-blue-400" />
               <span className="text-xs font-bold text-blue-400 uppercase tracking-wide">{type}</span>
             </div>
             <h4 className="font-bold text-gray-800 text-sm">Dining Out</h4>
           </div>
        </div>
      );
    }

    const recipe = getRecipe(recipeId);

    // 2. Custom Text Meal Case
    if (!recipe) {
        return (
            <div className="flex items-center gap-3 p-3 bg-indigo-50 border border-indigo-100 rounded-xl shadow-sm cursor-default">
               <div className="w-12 h-12 bg-indigo-100 rounded-lg flex items-center justify-center shrink-0">
                  <PenTool className="w-6 h-6 text-indigo-500" />
               </div>
               <div className="flex-1 min-w-0">
                 <div className="flex items-center gap-2 mb-0.5">
                   <Icon className="w-3 h-3 text-indigo-400" />
                   <span className="text-xs font-bold text-indigo-400 uppercase tracking-wide">{type}</span>
                 </div>
                 <h4 className="font-bold text-gray-800 text-sm truncate">{recipeId}</h4>
               </div>
            </div>
        );
    }

    // 3. Saved Recipe Case
    return (
      <div 
        onClick={() => onRecipeClick(recipeId)}
        className="flex items-center gap-3 p-3 bg-[#FDFBF7] border border-[#D8CFC0] rounded-xl hover:border-[#1D3B2A]/50 hover:shadow-sm transition-all cursor-pointer group"
      >
        <div className="w-12 h-12 bg-[#EDE6D8] rounded-lg overflow-hidden shrink-0">
          <img src={recipe.imageUrl} className="w-full h-full object-cover" alt="" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 mb-0.5">
            <Icon className="w-3 h-3 text-[#C4622D]" />
            <span className="text-xs font-semibold text-[#5C564E]">{type}</span>
          </div>
          <h4 className="font-display font-semibold text-[#1C1915] text-sm truncate group-hover:text-[#1D3B2A] transition-colors">
            {recipe.title}
          </h4>
        </div>
        <ChevronRight className="w-4 h-4 text-[#D8CFC0] group-hover:text-[#1D3B2A]" />
      </div>
    );
  };

  return (
    <div className="mb-8">
      <div className="flex items-center justify-between mb-3.5">
        <h2 className="font-display text-lg font-semibold text-[#1C1915] flex items-center gap-2">
          <Calendar className="w-4 h-4 text-[#1D3B2A]" />
          Today's menu <span className="text-[#5C564E] font-sans text-sm font-normal">({today})</span>
        </h2>
        <button 
          onClick={onGoToPlanner}
          className="text-sm text-[#1D3B2A] font-medium hover:text-[#C4622D] transition-colors"
        >
          Edit plan
        </button>
      </div>

      {!hasMeals ? (
        <div 
          onClick={onGoToPlanner}
          className="bg-[#FDFBF7] border border-dashed border-[#D8CFC0] rounded-2xl p-6 text-center hover:border-[#1D3B2A]/60 hover:bg-[#EDE6D8]/40 transition-all cursor-pointer group"
        >
          <Utensils className="w-7 h-7 text-[#5C564E]/60 mx-auto mb-2 group-hover:text-[#C4622D] transition-colors" />
          <p className="text-[#1C1915] font-medium text-sm">Nothing planned for today.</p>
          <p className="text-xs text-[#5C564E] mt-0.5">Click to add meals to this week's board</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {todaysMeals?.['Breakfast'] && <MealCard type="Breakfast" recipeId={todaysMeals['Breakfast']} icon={Coffee} />}
          {todaysMeals?.['Lunch'] && <MealCard type="Lunch" recipeId={todaysMeals['Lunch']} icon={Utensils} />}
          {todaysMeals?.['Dinner'] && <MealCard type="Dinner" recipeId={todaysMeals['Dinner']} icon={Moon} />}
        </div>
      )}
    </div>
  );
};

export default TodaysMenu;
