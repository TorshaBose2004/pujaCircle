import React from 'react';
import { Link } from 'react-router-dom';
import { Priest } from '@/types/priest.types';
import { Button } from '@/components/ui/button';
import { formatINR, getInitials, formatLocalityName } from '@/lib/utils';
import {
  Star,
  MapPin,
  ShieldCheck,
  ArrowRight,
  Languages,
  Clock,
  Flame,
  CheckCircle2,
} from 'lucide-react';

interface PriestCardProps {
  priest: Priest;
  tempPincode?: string;
  tempLocation?: string;
  showMatchLabel?: boolean;
}

/**
 * Clean 3-column PriestCard matching the PujaCircle directory reference:
 * Left: Priest profile & trust indicators
 * Center: Languages, Areas served, Ceremonies performed
 * Right: Starting Dakshina & Book Purohit CTA
 */
export const PriestCard: React.FC<PriestCardProps> = ({
  priest,
  tempPincode,
  tempLocation,
  showMatchLabel = false,
}) => {
  const activeServices = (priest.services || []).filter((s) => s.isActive !== false);
  const prices = activeServices.map((s) => s.price);
  const minPrice = prices.length > 0 ? Math.min(...prices) : 2100;

  const displayName = priest.displayName || priest.fullName;
  const hasReviews = Boolean(
    priest.reviewCount &&
    priest.reviewCount > 0 &&
    priest.rating &&
    Number(priest.rating) > 0
  );
  const ratingValue = hasReviews ? Number(priest.rating).toFixed(1) : null;
  const reviewTotal = priest.reviewCount || 0;
  const completedPujas = priest.completedPujas ?? 0;

  const serviceAreasPreview =
    priest.serviceAreas && priest.serviceAreas.length > 0
      ? priest.serviceAreas
        .map(formatLocalityName)
        .filter(Boolean)
        .slice(0, 3)
        .join(', ')
      : priest.city;

  const topPujas = activeServices
    .slice(0, 3)
    .map((s) => s.serviceName)
    .filter(Boolean);

  const matchLabel =
    showMatchLabel &&
      typeof priest.matchScore === 'number' &&
      Number.isFinite(priest.matchScore)
      ? priest.matchScore >= 80
        ? { text: 'Excellent Match', classes: 'bg-emerald-50 border-emerald-200 text-emerald-800' }
        : priest.matchScore >= 55
          ? { text: 'Good Match', classes: 'bg-amber-50 border-amber-200 text-amber-900' }
          : { text: 'Partial Match', classes: 'bg-stone-100 border-stone-200 text-stone-700' }
      : null;

  const detailParams = new URLSearchParams();
  if (tempPincode) detailParams.set('tempPincode', tempPincode);
  if (tempLocation) detailParams.set('tempLocation', tempLocation);
  const detailQs = detailParams.toString();
  const priestDetailUrl = detailQs ? `/priests/${priest.id}?${detailQs}` : `/priests/${priest.id}`;

  return (
    <div className="w-full bg-white border border-amber-200/90 hover:border-amber-400 rounded-xl shadow-xs hover:shadow-md transition-all duration-200 flex flex-col md:flex-row items-stretch justify-between p-4 sm:p-5 gap-4 sm:gap-6 group">
      {/* Left: Priest Profile */}
      <div className="flex items-start gap-3.5 md:w-2/5 min-w-0">
        <div className="flex flex-col items-center gap-2 shrink-0">
          <div className="relative">
            {priest.profileImageUrl ? (
              <img
                src={priest.profileImageUrl}
                alt={displayName}
                className="h-16 w-16 sm:h-20 sm:w-20 rounded-lg object-cover ring-1 ring-amber-300 bg-amber-50"
                loading="lazy"
              />
            ) : (
              <div className="h-16 w-16 sm:h-20 sm:w-20 rounded-lg bg-red-900 text-amber-100 flex items-center justify-center font-serif text-xl font-bold ring-1 ring-amber-300 select-none">
                {getInitials(displayName)}
              </div>
            )}
            <div
              className="absolute -bottom-1 -right-1 bg-red-800 text-white rounded-full p-0.5 border-2 border-white"
              title="Gurukul Lineage Verified"
            >
              <ShieldCheck className="h-3 w-3" />
            </div>
          </div>

          <div className="inline-flex items-center justify-center gap-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-[11px] font-semibold text-stone-800">
            <Star
              className={`h-3 w-3 shrink-0 ${hasReviews ? 'fill-amber-500 text-amber-500' : 'text-stone-400'}`}
            />
            {hasReviews ? (
              <span>
                {ratingValue} <span className="text-stone-500">({reviewTotal})</span>
              </span>
            ) : (
              <span className="text-stone-500">New</span>
            )}
          </div>
        </div>

        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={priestDetailUrl}
              className="text-base sm:text-lg font-bold font-serif text-stone-900 group-hover:text-red-800 transition-colors truncate"
            >
              {displayName}
            </Link>
            {matchLabel && typeof priest.matchScore === 'number' && (
              <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${matchLabel.classes}`}>
                {Math.round(priest.matchScore)}% {matchLabel.text}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-50 text-red-900 border border-red-200 font-semibold">
              <ShieldCheck className="h-3 w-3 text-red-700" />
              Vedic Verified
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-950 border border-amber-200 font-semibold">
              <Clock className="h-3 w-3 text-amber-700" />
              {priest.experienceYears}+ Yrs
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stone-100 text-stone-800 border border-stone-200 font-medium">
              <Flame className="h-3 w-3 text-amber-600" />
              {completedPujas} {completedPujas === 1 ? 'Puja' : 'Pujas'}
            </span>
          </div>

          <div className="flex items-center gap-1 text-xs text-stone-600 font-medium">
            <MapPin className="h-3.5 w-3.5 text-red-800 shrink-0" />
            <span className="truncate">
              {priest.city}, {priest.state}
            </span>
          </div>

          <p className="text-xs text-stone-600 leading-relaxed line-clamp-2">
            {priest.bio ||
              'Accredited Vedic purohit conducting authentic household ceremonies with complete vidhi guidance.'}
          </p>
        </div>
      </div>

      {/* Center: Priest Information */}
      <div className="flex-1 flex flex-col justify-center gap-2.5 pt-3 md:pt-0 border-t md:border-t-0 md:border-l border-amber-100 md:pl-5 min-w-0 text-xs">
        <div className="flex items-start gap-2 text-stone-700">
          <Languages className="h-3.5 w-3.5 text-red-800 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <span className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider block">
              Languages
            </span>
            <span className="text-stone-800 font-medium">
              {priest.languages?.join(', ') || 'Sanskrit, Hindi'}
            </span>
          </div>
        </div>

        <div className="h-px bg-amber-100/80" />

        <div className="flex items-start gap-2 text-stone-700">
          <MapPin className="h-3.5 w-3.5 text-amber-700 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <span className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider block">
              Areas Served
            </span>
            <span className="text-stone-800 font-medium line-clamp-1">
              {serviceAreasPreview || priest.city}
            </span>
          </div>
        </div>

        {topPujas.length > 0 && (
          <>
            <div className="h-px bg-amber-100/80" />
            <div className="flex items-start gap-2 text-stone-700">
              <Flame className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <span className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider block">
                  Ceremonies
                </span>
                <span className="text-stone-800 font-medium line-clamp-1">
                  {topPujas.join(' • ')}
                </span>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Right: Booking Section */}
      <div className="flex flex-row md:flex-col justify-between md:justify-center items-center md:items-end gap-3 pt-3 md:pt-0 border-t md:border-t-0 md:border-l border-amber-200/80 md:pl-6 shrink-0 md:w-44">
        <div className="text-left md:text-right space-y-0.5">
          <span className="text-[10px] text-stone-500 font-bold uppercase tracking-wider block">
            Starting Dakshina
          </span>
          <div className="text-2xl font-bold text-red-800 font-serif">
            {formatINR(minPrice)}
          </div>
          <div className="inline-flex items-center gap-1 text-[11px] text-emerald-800 font-medium">
            <CheckCircle2 className="h-3 w-3 text-emerald-700" />
            <span>Cash after puja</span>
          </div>
        </div>

        <Button
          asChild
          className="bg-red-800 hover:bg-red-900 text-white font-semibold px-4 h-10 rounded-lg shadow-xs cursor-pointer w-auto md:w-full"
        >
          <Link
            to={priestDetailUrl}
            className="flex items-center justify-center gap-1.5 text-xs w-full"
          >
            <span>Book Purohit</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </Button>
      </div>
    </div>
  );
};

export default PriestCard;
