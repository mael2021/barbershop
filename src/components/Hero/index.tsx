import { ArrowRight, Calendar, Scissors } from "lucide-react";
import { Link } from "react-router";
import { InstallAppButton } from "@/components/InstallAppButton";
import { MasterCutsWordmark } from "@/components/MasterCutsWordmark";
import { visitCardEnabled } from "@/consts/features";

const LoyaltyCardIcon = () => (
  <svg aria-hidden="true" viewBox="0 0 28 20" className="h-4 w-6 shrink-0 drop-shadow-[0_2px_5px_rgba(236,201,120,0.4)]">
    <defs>
      <linearGradient id="hero-card-bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#2a241a" />
        <stop offset="100%" stopColor="#12100c" />
      </linearGradient>
      <linearGradient id="hero-card-gold" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#fdf0c8" />
        <stop offset="55%" stopColor="#ecc978" />
        <stop offset="100%" stopColor="#b5852e" />
      </linearGradient>
    </defs>
    <rect x="0.75" y="0.75" width="26.5" height="18.5" rx="3.5" fill="url(#hero-card-bg)" stroke="url(#hero-card-gold)" strokeWidth="1.4" />
    <rect x="3.8" y="4.5" width="5.8" height="4.4" rx="1" fill="url(#hero-card-gold)" />
    <path d="M5.7 4.5v4.4M7.7 4.5v4.4M3.8 6.7h5.8" stroke="#241c0e" strokeWidth="0.55" opacity="0.6" />
    <path
      d="M21 5.2l.85 1.7 1.85.27-1.35 1.3.32 1.83L21 9.43l-1.67.87.32-1.83-1.35-1.3 1.85-.27z"
      fill="url(#hero-card-gold)"
    />
    <rect x="3.8" y="13.2" width="11" height="1.6" rx="0.8" fill="url(#hero-card-gold)" opacity="0.85" />
    <rect x="17" y="13.2" width="6.2" height="1.6" rx="0.8" fill="#ff9e35" opacity="0.95" />
  </svg>
);

export const Hero = ({ onBookingClick }: { onBookingClick: () => void }) => {
  return (
    <section className="relative grid min-h-screen place-content-center items-center overflow-hidden">
      <div className="absolute top-4 right-0 z-20">
        <InstallAppButton target="main" variant="hero" label="Atajo app" />
      </div>
      <div className="absolute inset-0 opacity-20">
        <div className="absolute top-20 left-10 h-32 w-32 rounded-full bg-electric-blue blur-3xl"></div>
        <div className="absolute right-10 bottom-20 h-40 w-40 rounded-full bg-hot-pink blur-3xl"></div>
        <div className="absolute top-1/2 left-1/3 h-24 w-24 rounded-full bg-neon-green blur-2xl"></div>
      </div>

      <div className="z-10 flex flex-col items-center justify-center gap-8 pb-16 text-center">
        <div className="animate-fade-in flex flex-col justify-center gap-4">
          <h1 className="font-anton leading-7 uppercase">
            <MasterCutsWordmark
              masterClassName="graffiti-shadow animate-gradient-shift bg-size-[400%_400%] text-8xl"
              cutsClassName="graffiti-shadow mt-1 block text-6xl"
            />
          </h1>
        </div>
        <div className="flex items-center justify-center gap-4">
          <div className="h-8 w-1 bg-gradient-to-b from-electric-blue to-transparent"></div>
          <Scissors className="animate-glow h-8 w-8 text-electric-blue" />
          <div className="h-8 w-1 bg-gradient-to-b from-neon-green to-transparent"></div>
        </div>
        <div className="flex flex-col items-center gap-3.5">
          <div className="animate-cta-breathe">
            <button
              type="button"
              className="group relative inline-flex cursor-pointer items-center justify-center gap-2.5 overflow-hidden rounded-full bg-gradient-to-r from-urban-purple via-[#c056a8] to-spray-orange px-9 py-4 text-center text-sm font-extrabold tracking-wider text-nowrap text-white uppercase shadow-[inset_0_1px_0_rgba(255,255,255,0.32),0_14px_34px_-10px_rgba(255,158,53,0.55)] ring-1 ring-white/20 transition-all duration-300 hover:scale-105 hover:brightness-110 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-spray-orange sm:text-[15px]"
              onClick={onBookingClick}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 -skew-x-20 bg-gradient-to-r from-transparent via-white/30 to-transparent opacity-0 transition-all duration-700 group-hover:left-[120%] group-hover:opacity-100"
              />
              <Calendar className="relative size-[18px]" />
              <span className="relative">Reservar ahora</span>
              <ArrowRight className="relative size-4 transition-transform duration-200 group-hover:translate-x-1" />
            </button>
          </div>
          {visitCardEnabled && (
            <Link
              className="group inline-flex min-h-9 items-center gap-2 rounded-full border border-[#ecc978]/35 bg-[#1e1d24]/95 px-3.5 py-1.5 text-xs font-semibold text-gray-100 shadow-[0_8px_22px_-12px_rgba(236,201,120,0.45)] transition-all duration-200 hover:scale-105 hover:border-[#ecc978]/75 hover:bg-[#26221c] hover:text-[#fae8b4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-spray-orange"
              to="/wallet"
            >
              <LoyaltyCardIcon />
              <span>Mi tarjeta de visitas</span>
            </Link>
          )}
        </div>

        <p className="font-mono text-sm tracking-wider text-gray-400">🔥 CORTES • ESTILO • BARBERÍA 🔥</p>
      </div>
    </section>
  );
};
