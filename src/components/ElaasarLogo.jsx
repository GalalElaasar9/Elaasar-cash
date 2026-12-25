import React, { useState } from 'react';
import elaasarLogoImg from '../assets/elaasar-logo.png';

const LOGO_SOURCES = [elaasarLogoImg, '/elaasar-logo.jpg', '/icons/icon-192.png'];

/**
 * ElaasarLogo - الشعار والهوية البصرية الرسمية لـ "الأعصر لخدمات المحمول"
 * يدعم شعار الصورة الفائقة الدقة مع بديل الفيكتور SVG فائق النقاء والتكيف مع الوضعين الليلي والنهاري.
 */
export default function ElaasarLogo({
  size = 'md',
  showSubtitle = true,
  hideText = false,
  variant = 'horizontal',
  onClick,
  className = ''
}) {
  const [logoIndex, setLogoIndex] = useState(0);
  const currentLogoSrc = LOGO_SOURCES[logoIndex] || null;

  // Responsive size definitions
  const emblemSizes = {
    sm: 'w-7 h-7 sm:w-8 sm:h-8',
    md: 'w-9 h-9 sm:w-10 sm:h-10 md:w-11 md:h-11',
    lg: 'w-12 h-12 sm:w-14 sm:h-14 md:w-16 md:h-16',
    xl: 'w-18 h-18 sm:w-20 sm:h-20 md:w-24 md:h-24'
  };

  const titleSizes = {
    sm: 'text-xs sm:text-sm font-black',
    md: 'text-sm sm:text-base md:text-lg font-black',
    lg: 'text-lg sm:text-xl md:text-2xl font-black',
    xl: 'text-xl sm:text-2xl md:text-3xl font-black'
  };

  return (
    <div
      onClick={onClick}
      className={`flex ${variant === 'vertical' ? 'flex-col items-center text-center' : 'items-center'} ${hideText ? 'justify-center gap-0' : 'gap-2.5 sm:gap-3'} select-none group cursor-pointer ${className}`}
    >

      {/* 1. Emblem Container with Glow & Gradient Ring */}
      <div className={`relative ${emblemSizes[size]} shrink-0 transition-transform duration-300 group-hover:scale-105`}>

        {/* Ambient Backlight Glow */}
        <div className="absolute -inset-0.5 rounded-2xl bg-gradient-to-tr from-red-600 to-rose-600 opacity-60 blur-xs group-hover:opacity-100 group-hover:blur-sm transition-all duration-300" />

        {/* Emblem Body */}
        <div className="relative w-full h-full rounded-2xl overflow-hidden bg-slate-950 ring-1 ring-white/20 shadow-md shadow-red-600/20 flex items-center justify-center">
          {currentLogoSrc ? (
            <img
              src={currentLogoSrc}
              alt="الأعصر لخدمات المحمول"
              onError={() => setLogoIndex((idx) => idx + 1)}
              className="w-full h-full object-cover object-center group-hover:scale-110 transition-transform duration-300"
            />
          ) : (
            /* Fallback Vector SVG in case all image sources fail */
            <svg
              viewBox="0 0 100 100"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="w-full h-full p-1"
            >
              <rect width="100" height="100" rx="20" fill="#0f172a" />
              <rect x="28" y="16" width="44" height="68" rx="8" fill="#1e293b" stroke="#e11d48" strokeWidth="3" />
              <path d="M 24 62 C 42 54, 58 44, 68 24 L 68 62 C 56 68, 40 70, 24 62 Z" fill="#dc2626" />
            </svg>
          )}
        </div>

      </div>

      {/* 2. Brand Typography & Tagline */}
      {!hideText && (
        <div className={`flex flex-col ${variant === 'vertical' ? 'items-center mt-1' : 'justify-center text-right'}`}>

          {/* Main Brand Title */}
          <div className="flex items-center gap-1.5 leading-tight">
            <span className={`${titleSizes[size]} tracking-tight text-slate-900 dark:text-white transition-colors`}>
              الأعـصـر
            </span>
            <span className={`${titleSizes[size]} bg-gradient-to-r from-red-600 via-rose-600 to-red-700 bg-clip-text text-transparent`}>
              كـاش
            </span>
          </div>

          {/* Subtitle / Services Pill - hidden on small mobile and tablet screens */}
          {showSubtitle && (
            <div className="hidden md:flex items-center gap-1.5 mt-0.5">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold bg-slate-100 text-slate-700 dark:bg-slate-800/90 dark:text-slate-300 border border-slate-200 dark:border-slate-700/80 shadow-xs">
                <span className="w-1.5 h-1.5 rounded-full bg-red-600 animate-pulse" />
                <span>خدمات المحمول والدفع الذكي</span>
              </span>
            </div>
          )}

        </div>
      )}

    </div>
  );
}
