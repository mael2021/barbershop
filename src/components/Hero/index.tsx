import { Calendar, Scissors, WalletCards } from "lucide-react";
import { Link } from "react-router";
import { MasterCutsWordmark } from "@/components/MasterCutsWordmark";
import { visitCardEnabled } from "@/consts/features";

export const Hero = ({ onBookingClick }: { onBookingClick: () => void }) => {
  return (
    <section className="relative grid min-h-screen place-content-center items-center overflow-hidden">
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
        <div className="flex flex-col items-center gap-4">
          <button
            className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-md bg-gradient-to-r from-urban-purple to-spray-orange px-8 py-4 text-center text-sm font-bold tracking-wide text-nowrap text-white uppercase transition-all duration-300 hover:scale-110 hover:from-spray-orange hover:to-urban-purple"
            onClick={onBookingClick}
          >
            <Calendar className="h-5 w-5" />
            Reservar ahora
          </button>
          {visitCardEnabled && (
            <Link
              className="inline-flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-semibold text-white/80 transition-colors hover:text-electric-blue focus-visible:outline-2 focus-visible:outline-electric-blue"
              to="/wallet"
            >
              <WalletCards aria-hidden="true" className="size-4" />
              Mi tarjeta de visitas
            </Link>
          )}
        </div>

        <p className="font-mono text-sm tracking-wider text-gray-400">🔥 CORTES • ESTILO • BARBERÍA 🔥</p>
      </div>
    </section>
  );
};
