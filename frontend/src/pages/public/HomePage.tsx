import React from "react";
import { Link } from "react-router-dom";
import { motion, Variants } from "framer-motion";
import { Button } from "@/components/ui/button";
import {
  Sparkles,
  ArrowRight,
  CheckCircle2,
  BookOpen,
  Users,
} from "lucide-react";
import { HeroVisualCarousel } from "@/components/common/HeroVisualCarousel";
import { FeaturedCeremoniesCarousel } from "@/components/common/FeaturedCeremoniesCarousel";

// HomePage
// High-contrast festive Indian temple aesthetic with modern scroll animations & microinteractions.
// Follows strict Phase 2 spec: Hero with dual CTAs, 3-step how-it-works, and featured catalog carousel.
export const HomePage: React.FC = () => {
  // Animation variants
  const containerVariants: Variants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: { staggerChildren: 0.12, delayChildren: 0.05 },
    },
  };

  const itemVariants: Variants = {
    hidden: { opacity: 0, y: 22 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] as const },
    },
  };

  return (
    <div className="flex flex-col text-stone-900 w-full overflow-x-clip">
      {/* Top Hero Section Header - Centered Content */}
      <div className="flex flex-col gap-10 sm:gap-14 pt-10 sm:pt-16 pb-4 px-4 max-w-6xl mx-auto w-full">
        <motion.section
          variants={containerVariants}
          initial="hidden"
          animate="visible"
          className="w-full flex flex-col items-center text-center gap-6"
        >
          {/* Sacred Mantra Tag with Shimmer Border */}
          <motion.div
            variants={itemVariants}
            className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/95 border border-brand-gold/50 text-brand-crimson text-xs font-bold shadow-xs hover:border-brand-gold hover:shadow-md transition-all cursor-default select-none"
          >
            <Sparkles className="h-3.5 w-3.5 text-brand-gold-deep animate-pulse" />
            <span className="font-serif tracking-wide text-brand-maroon">
              ॥ शुभं करोति कल्याणम् ॥
            </span>
            <span className="text-stone-300">|</span>
            <span className="text-stone-800 hidden sm:inline">
              Verified Vedic Purohits For Sacred Home Ceremonies
            </span>
            <span className="text-stone-800 sm:hidden">
              Verified Vedic Purohits
            </span>
          </motion.div>

          {/* Main Display Headline */}
          <motion.h1
            variants={itemVariants}
            className="text-3xl sm:text-5xl md:text-6xl font-bold tracking-tight text-brand-crimson font-serif leading-[1.15] max-w-4xl"
          >
            Authentic Vedic Pujas, <br />
            <span className="text-foreground">
              Conducted with Sanctity at Your Home
            </span>
          </motion.h1>

          {/* Subheading */}
          <motion.p
            variants={itemVariants}
            className="text-stone-800 font-medium text-sm sm:text-base md:text-lg max-w-2xl leading-relaxed"
          >
            Browse sacred Vedic ceremonies, prepare complete samagri offerings with authentic vidhi guidance, and book verified{" "}
            <span className="font-semibold text-brand-maroon">
              Gurukul Purohits
            </span>{" "}
            across West Bengal with direct in-person cash dakshina.
          </motion.p>

          {/* Dual Action CTAs with Micro-interaction */}
          <motion.div
            variants={itemVariants}
            className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-2 w-full max-w-md"
          >
            <Link to="/priests" className="w-full sm:w-auto flex-1">
              <Button
                size="lg"
                className="w-full h-13 text-base font-bold gap-2.5 bg-linear-to-r from-brand-crimson via-brand-maroon to-brand-maroon-deep hover:from-brand-maroon hover:to-brand-maroon-deep text-amber-100 px-8 py-3.5 rounded-md border-2 border-amber-400/50 shadow-[0_10px_25px_-5px_hsl(var(--brand-crimson)/0.45)] hover:shadow-[0_14px_30px_-4px_hsl(var(--brand-crimson)/0.6)] active:scale-[0.98] transition-all duration-300 cursor-pointer group"
              >
                <Users className="h-4 w-4 text-amber-300 transition-transform duration-300 group-hover:scale-110" />
                <span className="tracking-wide">Browse Priests</span>
                <ArrowRight className="h-4 w-4 text-amber-300 transition-transform duration-300 group-hover:translate-x-1" />
              </Button>
            </Link>

            <a href="#featured-catalog" className="w-full sm:w-auto flex-1">
              <Button
                size="lg"
                variant="outline"
                className="w-full h-13 px-7 text-sm sm:text-base font-bold border-2 border-brand-gold/50 text-stone-800 bg-white/90 hover:bg-amber-50/90 hover:border-brand-gold hover:text-brand-maroon rounded-md shadow-sm hover:shadow-md active:scale-[0.98] transition-all duration-200 cursor-pointer flex items-center justify-center gap-2 group"
              >
                <BookOpen className="h-4 w-4 text-brand-crimson transition-transform duration-300 group-hover:scale-110" />
                <span>Explore Ceremonies</span>
              </Button>
            </a>
          </motion.div>
        </motion.section>
      </div>

      {/* ==========================================================================
         Full-Width 3D Inward Curved Cylindrical Carousel Stage (100% Viewport Width)
         ========================================================================== */}
      <section className="w-screen relative left-1/2 right-1/2 ml-[-50vw] mr-[-50vw] my-2 overflow-hidden">
        <HeroVisualCarousel />
      </section>

      <div className="flex flex-col gap-14 sm:gap-20 py-6 sm:py-10 px-4 max-w-6xl mx-auto w-full">
        {/* ==========================================================================
           How PujaCircle Works (3-Step Guided Process with Scroll Reveal)
           ========================================================================== */}
        <motion.section
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          className="w-full bg-brand-maroon border border-brand-gold/60 ring-2 ring-brand-gold/20 text-white rounded-2xl p-8 sm:p-12 md:p-14 shadow-2xl relative overflow-hidden"
        >
          {/* Background Decorative Accent Ring */}
          <div className="absolute -right-20 -bottom-20 w-80 h-80 rounded-full border border-amber-400/10 pointer-events-none" />
          <div className="absolute -left-20 -top-20 w-80 h-80 rounded-full border border-amber-400/10 pointer-events-none" />

          <div className="text-center space-y-2 max-w-xl mx-auto mb-10 sm:mb-12 relative z-10">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400 text-red-950 text-xs font-extrabold shadow-sm">
              <CheckCircle2 className="h-3.5 w-3.5 text-red-950" />
              <span>Sankalp to Siddhi</span>
            </div>
            <h2 className="text-white font-serif text-3xl sm:text-4xl font-bold text-center">
              How PujaCircle Works
            </h2>
            <p className="text-amber-100/90 text-xs sm:text-sm text-center">
              From discovering the right ritual to sacred home completion—pure
              transparency every step of the way.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 sm:gap-6 relative z-10">
            {/* Step 1 */}
            <motion.div
              whileHover={{ y: -4 }}
              transition={{ duration: 0.2 }}
              className="flex flex-col items-center text-center p-6 rounded-xl bg-black/20 hover:bg-black/30 border border-amber-400/20 hover:border-amber-400/40 backdrop-blur-xs transition-all shadow-md group cursor-default"
            >
              <div className="w-14 h-14 rounded-full bg-linear-to-br from-amber-100 to-amber-200 border-2 border-brand-gold text-brand-maroon font-serif font-black text-2xl flex items-center justify-center shadow-lg shrink-0 group-hover:scale-105 transition-transform duration-300">
                1
              </div>
              <span className="text-[10px] uppercase font-bold tracking-widest text-amber-300 mt-4">
                Step 1 · Ceremony
              </span>
              <h3 className="text-white font-bold font-serif text-lg mt-1">
                Choose Your Ceremony
              </h3>
              <p className="text-amber-100/80 text-xs sm:text-sm leading-relaxed mt-2 max-w-xs">
                Explore traditional Vedic ceremonies—such as Griha Pravesh, Satyanarayan Katha, Rudrabhishek, or Vastu Shanti—with verified samagri requirements and vidhi steps.
              </p>
            </motion.div>

            {/* Step 2 */}
            <motion.div
              whileHover={{ y: -4 }}
              transition={{ duration: 0.2 }}
              className="flex flex-col items-center text-center p-6 rounded-xl bg-black/20 hover:bg-black/30 border border-amber-400/20 hover:border-amber-400/40 backdrop-blur-xs transition-all shadow-md group cursor-default"
            >
              <div className="w-14 h-14 rounded-full bg-linear-to-br from-amber-100 to-amber-200 border-2 border-brand-gold text-brand-maroon font-serif font-black text-2xl flex items-center justify-center shadow-lg shrink-0 group-hover:scale-105 transition-transform duration-300">
                2
              </div>
              <span className="text-[10px] uppercase font-bold tracking-widest text-amber-300 mt-4">
                Step 2 · Scholar
              </span>
              <h3 className="text-white font-bold font-serif text-lg mt-1">
                Select Verified Purohit
              </h3>
              <p className="text-amber-100/80 text-xs sm:text-sm leading-relaxed mt-2 max-w-xs">
                Select a verified Gurukul-trained purohit in Kolkata by language, traditions, and community rating. Reserve an auspicious date and time directly.
              </p>
            </motion.div>

            {/* Step 3 */}
            <motion.div
              whileHover={{ y: -4 }}
              transition={{ duration: 0.2 }}
              className="flex flex-col items-center text-center p-6 rounded-xl bg-black/20 hover:bg-black/30 border border-amber-400/20 hover:border-amber-400/40 backdrop-blur-xs transition-all shadow-md group cursor-default"
            >
              <div className="w-14 h-14 rounded-full bg-linear-to-br from-amber-100 to-amber-200 border-2 border-brand-gold text-brand-maroon font-serif font-black text-2xl flex items-center justify-center shadow-lg shrink-0 group-hover:scale-105 transition-transform duration-300">
                3
              </div>
              <span className="text-[10px] uppercase font-bold tracking-widest text-amber-300 mt-4">
                Step 3 · Sanctity
              </span>
              <h3 className="text-white font-bold font-serif text-lg mt-1">
                Home Vidhi & Cash Dakshina
              </h3>
              <p className="text-amber-100/80 text-xs sm:text-sm leading-relaxed mt-2 max-w-xs">
                Select a verified Gurukul-trained purohit in Kolkata by language
                and tradition. The priest conducts the sacred ceremony at your
                residence; pay transparent dakshina directly in cash upon
                completion.
              </p>
            </motion.div>
          </div>
        </motion.section>

        {/* ==========================================================================
           Sacred Puja Catalog (Featured Cards with Micro-Hover Motion)
           ========================================================================== */}
        <motion.section
          id="featured-catalog"
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          className="w-full space-y-6"
        >
          <div className="flex flex-col sm:flex-row items-start sm:items-end justify-between gap-2 border-b border-border pb-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-crimson uppercase tracking-wider mb-1">
                <BookOpen className="w-3.5 h-3.5" />
                <span>Sacred Puja Catalog</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold font-serif text-stone-900">
                Featured Ceremonies & Vidhis
              </h2>
            </div>
            <Link
              to="/priests"
              className="text-xs font-semibold text-brand-crimson hover:text-brand-maroon hover:underline inline-flex items-center gap-1 group"
            >
              <span>Explore all ceremonies & purohits</span>
              <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-1" />
            </Link>
          </div>

          <FeaturedCeremoniesCarousel />
        </motion.section>
      </div>
    </div>
  );
};

export default HomePage;
