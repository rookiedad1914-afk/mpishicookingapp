
import React from 'react';
import { Clock, Users, Heart, ArrowRight, ExternalLink } from 'lucide-react';
import { Recipe } from '../types';

interface RecipeCardProps {
  recipe: Recipe;
  onClick: (id: string) => void;
  onToggleFavorite: (e: React.MouseEvent, id: string) => void;
}

const RecipeCard: React.FC<RecipeCardProps> = ({ recipe, onClick, onToggleFavorite }) => {
  return (
    <div 
      onClick={() => onClick(recipe.id)}
      className="group bg-[#FDFBF7] rounded-2xl shadow-[0_1px_2px_rgba(28,25,21,0.04)] hover:shadow-[0_10px_28px_rgba(28,25,21,0.08)] transition-all duration-300 border border-[#D8CFC0] hover:border-[#C4622D]/60 overflow-hidden cursor-pointer flex flex-col h-full hover:-translate-y-0.5"
    >
      <div className="relative h-48 overflow-hidden bg-[#EDE6D8]">
        <img 
          src={recipe.imageUrl} 
          alt={recipe.title} 
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
          loading="lazy"
        />
        <button
          onClick={(e) => onToggleFavorite(e, recipe.id)}
          className="absolute top-3 right-3 p-2 bg-[#FDFBF7]/90 backdrop-blur-sm rounded-full border border-[#D8CFC0]/70 hover:bg-[#FDFBF7] transition-all"
        >
          <Heart 
            className={`w-4 h-4 ${recipe.isFavorite ? 'fill-[#C4622D] text-[#C4622D]' : 'text-[#5C564E]'}`} 
          />
        </button>
        <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-[#1C1915]/70 to-transparent p-4 pt-12">
           <div className="flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
              {recipe.tags.slice(0, 3).map(tag => (
                <span key={tag} className="px-2.5 py-0.5 text-[11px] font-medium bg-[#FDFBF7]/20 text-[#FDFBF7] backdrop-blur-sm rounded-full whitespace-nowrap border border-white/15">
                  {tag}
                </span>
              ))}
           </div>
        </div>
      </div>
      
      <div className="p-5 flex-1 flex flex-col">
        <h3 className="font-display font-semibold text-lg text-[#1C1915] mb-1 leading-snug group-hover:text-[#1D3B2A] transition-colors">
          {recipe.title}
        </h3>
        {recipe.authorName && (
          <p className="text-xs text-[#5C564E] font-medium mb-2">
            by {recipe.authorName}
          </p>
        )}
        
        <div className="flex items-center justify-between text-xs text-[#5C564E] mt-auto pt-3.5 border-t border-[#EDE6D8] tabular-nums">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#1D3B2A]" />
              <span>{recipe.prepTime + recipe.cookTime}m</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-[#1D3B2A]" />
              <span>{recipe.servings}</span>
            </div>
          </div>
          <div className="flex items-center gap-3">
             {recipe.sourceUrl && (
                <a 
                  href={recipe.sourceUrl} 
                  target="_blank" 
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="text-[#5C564E] hover:text-[#1D3B2A] transition-colors"
                  title="View Source"
                >
                    <ExternalLink className="w-4 h-4" />
                </a>
             )}
             <ArrowRight className="w-4 h-4 text-[#C4622D] group-hover:translate-x-1 transition-transform" />
          </div>
        </div>
      </div>
    </div>
  );
};

export default RecipeCard;
