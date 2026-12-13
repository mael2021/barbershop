import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { UserRoundPlus } from "lucide-react";
import {
  AnnouncementBanner,
  Footer,
  Hero,
  ServiceSection,
  SupportiveCTA,
  BookingForm,
  InfoSection,
} from "@/components";
import { invitationParam, isVisitCardCode, storeReferralCode } from "@/lib/visitCard";
import { visitCardEnabled } from "@/consts/features";
import { hasBookingDraft } from "@/components/BookingForm/bookingDraft";

export const HomePage = () => {
  const [params] = useSearchParams();
  const invitation = params.get(invitationParam);
  // Reabre la reserva si el cliente vuelve de iniciar sesión con Google a mitad del proceso.
  const [isBookingOpen, setIsBookingOpen] = useState<boolean>(() => visitCardEnabled && hasBookingDraft());
  const [selectedService, setSelectedService] = useState<string>("");

  useEffect(() => {
    if (visitCardEnabled && isVisitCardCode(invitation)) storeReferralCode(invitation);
  }, [invitation]);

  const handleBookingClick = () => {
    setSelectedService("");
    setIsBookingOpen(true);
  };

  const handleBookService = (service: string) => {
    setSelectedService(service);
    setIsBookingOpen(true);
  };

  const handleCloseBooking = () => {
    setIsBookingOpen(false);
    setSelectedService("");
  };

  return (
    <div className="bg-gradient-to-br from-graffiti-dark via-graffiti-gray to-black px-4">
      <AnnouncementBanner />
      {visitCardEnabled && isVisitCardCode(invitation) && (
        <section
          aria-labelledby="received-invitation-title"
          className="mx-auto mt-5 flex max-w-4xl flex-wrap items-center gap-4 rounded-xl border border-electric-blue/25 bg-black/40 p-4 sm:p-5"
        >
          <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-electric-blue/10 text-electric-blue">
            <UserRoundPlus aria-hidden="true" className="size-5" />
          </div>
          <div className="min-w-0 flex-[1_1_14rem]">
            <h2 id="received-invitation-title" className="font-bold text-white">
              Te invitaron a Master Cuts
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-gray-300">
              Crea tu cuenta al reservar y tu amigo ganará 2 sellos con tu primera visita.
            </p>
            <p className="mt-2 font-mono text-xs break-all text-electric-blue">{invitation}</p>
          </div>
          <button
            type="button"
            onClick={handleBookingClick}
            className="min-h-11 cursor-pointer rounded-lg bg-electric-blue px-4 text-sm font-bold text-black transition-colors hover:bg-cyan-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-electric-blue"
          >
            Reservar cita
          </button>
        </section>
      )}
      <Hero onBookingClick={handleBookingClick} />
      <ServiceSection onBookService={handleBookService} />
      <SupportiveCTA />
      <InfoSection />
      <Footer />
      <BookingForm isOpen={isBookingOpen} onClose={handleCloseBooking} preSelectedService={selectedService} />
    </div>
  );
};
