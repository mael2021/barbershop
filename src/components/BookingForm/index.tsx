import { useState, useEffect, useRef } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from "@/components/ui/card";
import { Calendar, Clock, User, X, ChevronLeft, ChevronRight, MessageCircle } from "lucide-react";
import { supabase } from "@/supabase/client";
import { services, DESVANECIDO_LAVADO_AUTO, DESVANECIDO_LAVADO_AUTO_CALENDAR_COLOR_ID } from "@/consts/services";
import { toast } from "@pheralb/toast";
import { BookingSummary } from "@/components";
import { ClosedDatesNotice } from "@/components/ClosedDatesNotice";
import { celebrateBooking } from "@/lib/confetti";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import {
  getBaseSlotsForDate,
  getSpecialSchedule,
  STANDARD_TIME_SLOTS,
  toDateKey,
} from "@/consts/schedule";
import {
  getBlockedTimesForDate,
  getMergedUpcomingClosedDateGroups,
  isDateClosedWithOverrides,
  useScheduleOverrides,
  type ScheduleOverridesMap,
} from "@/lib/scheduleOverrides";
import { ContactFields } from "./ContactFields";
import { ServicePicker } from "./ServicePicker";
import { AccountChoice, StampReminderBanner, type PendingSignupContact } from "./AccountChoice";
import { type AuthMode } from "@/components/AuthPanel";
import { clearBookingDraft, readBookingDraft, saveBookingDraft } from "./bookingDraft";
import { forgetBookingContact, rememberBookingContact } from "./rememberedContact";
import { bookingFormSchema, type BookingFormData } from "./schema";
import { visitCardEnabled } from "@/consts/features";
import { fetchProfile, syncAccount, useSession } from "@/lib/auth";

// Horas ocupadas del día. Usa la función get_booked_times (no expone datos personales y
// funciona igual con sesión o sin ella); si aún no existe en la base, consulta la tabla.
const fetchBookedTimes = async (date: string): Promise<string[]> => {
  const { data, error } = await supabase.rpc("get_booked_times", { p_date: date });
  if (!error) return Array.isArray(data) ? (data as string[]) : [];

  const fallback = await supabase.from("reservations").select("time").eq("date", date).eq("status", "confirmed");
  if (fallback.error) throw fallback.error;
  return (fallback.data ?? []).map((row: { time: string }) => row.time);
};

// Eliminado: interfaz de eventos de Google ya no usada en disponibilidad local

interface BookingFormProps {
  isOpen: boolean;
  onClose: () => void;
  preSelectedService?: string;
  excludedServices?: string[];
}

const stepFields: Exclude<keyof BookingFormData, "rememberContact">[][] = [["services"], ["date"], ["time"], ["email", "name", "phone"]];

export const BookingForm = ({ isOpen, onClose, preSelectedService, excludedServices = [] }: BookingFormProps) => {
  const [currentStep, setCurrentStep] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [availableSlots, setAvailableSlots] = useState<Set<string>>(new Set());
  const [isLoadingSlots, setIsLoadingSlots] = useState(false);
  const [step4AuthMode, setStep4AuthMode] = useState<AuthMode | null>(null);
  const [isLoadingProfile, setIsLoadingProfile] = useState(false);
  const [isVerifyingStep4Session, setIsVerifyingStep4Session] = useState(false);
  const hasRestoredDraftRef = useRef(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const form = useForm<BookingFormData>({
    resolver: zodResolver(bookingFormSchema),
    mode: "onTouched",
    defaultValues: {
      services: [],
      date: "",
      time: "",
      name: "",
      phone: "",
      email: "",
      rememberContact: false,
    },
  });

  const { handleSubmit, setValue, watch, formState: { errors }, trigger, reset, getValues } = form;
  const formData = watch();
  const currentFields = stepFields[currentStep - 1];
  const isCurrentStepValid = currentFields.every(field => formData[field].length > 0);
  const { session, isLoading: isSessionLoading, revalidate } = useSession();
  const { overrides: scheduleOverrides, refresh: refreshScheduleOverrides } = useScheduleOverrides();
  const accountSession = visitCardEnabled ? session : null;
  const accountUserId = accountSession?.user.id;
  const accountEmail = accountSession?.user.email?.toLowerCase();
  const accountMeta = (accountSession?.user.user_metadata ?? {}) as Record<string, unknown>;
  const accountMetaName =
    typeof accountMeta.full_name === "string"
      ? accountMeta.full_name.trim()
      : typeof accountMeta.name === "string"
        ? accountMeta.name.trim()
        : "";
  const accountMetaPhone = typeof accountMeta.phone === "string" ? accountMeta.phone.replace(/\D/g, "") : "";

  // Al llegar al paso 4, valida contra Supabase Auth que la sesión guardada siga vigente.
  useEffect(() => {
    if (!isOpen || currentStep !== 4 || !visitCardEnabled) {
      setIsVerifyingStep4Session(false);
      return;
    }

    let ignore = false;
    setIsVerifyingStep4Session(true);

    revalidate()
      .then(result => {
        if (ignore) return;
        if (result.wasInvalidated) {
          setValue("email", "");
          setValue("name", "");
          setValue("phone", "");
          setValue("rememberContact", false);
          setStep4AuthMode(null);
          toast.warning({
            text: "Tu sesión ya no es válida",
            description: "Inicia sesión de nuevo o continúa como invitado para terminar tu cita.",
          });
        }
      })
      .catch(error => console.error("No se pudo validar la sesión:", error))
      .finally(() => {
        if (!ignore) setIsVerifyingStep4Session(false);
      });

    return () => {
      ignore = true;
    };
  }, [isOpen, currentStep, revalidate, setValue]);

  // Con sesión válida en el paso 4: llena al instante correo, nombre y teléfono sin perder la cita.
  useEffect(() => {
    if (!isOpen || currentStep !== 4 || isVerifyingStep4Session || !accountUserId) {
      setIsLoadingProfile(false);
      return;
    }
    let ignore = false;

    setStep4AuthMode(null);
    if (accountEmail) setValue("email", accountEmail, { shouldValidate: true });
    setValue("rememberContact", false);

    // Relleno instantáneo desde metadatos (útil justo después de crear cuenta).
    if (!getValues("name").trim() && bookingFormSchema.shape.name.safeParse(accountMetaName).success) {
      setValue("name", accountMetaName, { shouldValidate: true });
    }
    if (!getValues("phone").trim() && bookingFormSchema.shape.phone.safeParse(accountMetaPhone).success) {
      setValue("phone", accountMetaPhone, { shouldValidate: true });
    }

    void syncAccount();
    setIsLoadingProfile(true);

    fetchProfile(accountUserId)
      .then(profile => {
        if (ignore || !profile) return;
        const saved = { name: profile.full_name.trim(), phone: profile.phone ?? "" };
        for (const name of ["name", "phone"] as const) {
          if (!getValues(name).trim() && bookingFormSchema.shape[name].safeParse(saved[name]).success) {
            setValue(name, saved[name], { shouldValidate: true });
          }
        }
      })
      .catch(error => console.error("No se pudo cargar el perfil:", error))
      .finally(() => {
        if (!ignore) setIsLoadingProfile(false);
      });

    return () => { ignore = true; };
  }, [isOpen, currentStep, isVerifyingStep4Session, accountUserId, accountEmail, accountMetaName, accountMetaPhone, getValues, setValue]);

  // Al volver de confirmar correo, restablecer contraseña o OAuth, retoma la cita en el paso final.
  useEffect(() => {
    if (!isOpen) {
      hasRestoredDraftRef.current = false;
      return;
    }
    if (!visitCardEnabled || hasRestoredDraftRef.current) return;
    const draft = readBookingDraft();
    if (!draft) return;
    hasRestoredDraftRef.current = true;
    setValue("services", draft.services, { shouldValidate: true });
    setValue("date", draft.date, { shouldValidate: true });
    setValue("time", draft.time, { shouldValidate: true });
    setCurrentStep(stepFields.length);
  }, [isOpen, setValue]);

  useEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = 0;
  }, [currentStep]);

  // Al abrir el modal, refresca posibles cierres o bloqueos hechos desde /admin.
  useEffect(() => {
    if (isOpen) {
      void refreshScheduleOverrides();
    }
  }, [isOpen, refreshScheduleOverrides]);

  // Devuelve los horarios que aplican a una fecha concreta (YYYY-MM-DD)
  const getSlotsForDate = (date: string, activeOverrides: ScheduleOverridesMap = scheduleOverrides): string[] => {
    const hasOpenOverride = Boolean(activeOverrides[date] && !activeOverrides[date].is_closed);
    return getBaseSlotsForDate(date, hasOpenOverride);
  };

  const filterPastTimeSlots = (date: string, availableSlots: Set<string>): Set<string> => {
    const today = new Date();
    const selectedDate = new Date(date + "T00:00:00");
    
    if (selectedDate.toDateString() !== today.toDateString()) {
      return availableSlots;
    }
    
    const currentHour = today.getHours();
    const currentMinute = today.getMinutes();
    
    const filteredSlots = new Set<string>();
    
    availableSlots.forEach(timeSlot => {
      const timeMatch = timeSlot.match(/(\d+):(\d+)\s*(AM|PM)/);
      if (!timeMatch) return;
      
      const [, hours, minutes, period] = timeMatch;
      let slotHour = parseInt(hours);
      const slotMinute = parseInt(minutes);
      
      if (period === "AM" && slotHour === 12) {
        slotHour = 0;
      } else if (period === "PM" && slotHour !== 12) {
        slotHour += 12;
      }
      
      const slotEndTime = new Date();
      slotEndTime.setHours(slotHour, slotMinute + 30, 0, 0); 
      
      const currentTime = new Date();
      currentTime.setHours(currentHour, currentMinute, 0, 0);
      
      if (slotEndTime > currentTime) {
        filteredSlots.add(timeSlot);
      }
    });
    
    return filteredSlots;
  };

  // Función para añadir un servicio
  const addService = (serviceName: string) => {
    const currentServices = formData.services || [];
    if (!currentServices.includes(serviceName)) {
      setValue("services", [...currentServices, serviceName], { shouldValidate: true });
    }
  };

  // Función para remover un servicio
  const removeService = (serviceName: string) => {
    const currentServices = formData.services || [];
    setValue("services", currentServices.filter(s => s !== serviceName), { shouldValidate: true });
  };

  // Función para obtener el precio total
  const getTotalPrice = () => {
    const selectedServices = formData.services || [];
    return selectedServices.reduce((total, serviceName) => {
      const service = services.find(s => s.name === serviceName);
      return total + (service?.price || 0);
    }, 0);
  };

  // Efecto para manejar el servicio preseleccionado
  useEffect(() => {
    if (isOpen && preSelectedService) {
      setValue("services", [preSelectedService], { shouldValidate: true });
    }
  }, [preSelectedService, isOpen, setValue]);

  // Efecto para resetear el formulario cuando se cierra
  useEffect(() => {
    if (!isOpen) {
      reset({
        services: [],
        date: "",
        time: "",
        name: "",
        phone: "",
        email: "",
        rememberContact: false,
      });
      setCurrentStep(1);
      setStep4AuthMode(null);
    }
  }, [isOpen, reset, setCurrentStep]);

  // Función para verificar disponibilidad consultando la base de datos y bloqueos del admin
  const checkGoogleCalendarAvailability = async (
    date: string,
    activeOverrides: ScheduleOverridesMap = scheduleOverrides,
  ): Promise<Set<string>> => {
    try {
      // Fechas cerradas (domingos normales, festivos o cerradas desde /admin)
      if (isDateClosedWithOverrides(date, activeOverrides)) {
        return new Set();
      }

      const daySlots = getSlotsForDate(date, activeOverrides);
      const adminBlockedTimes = getBlockedTimesForDate(date, activeOverrides);

      let bookedTimes: string[];
      try {
        bookedTimes = await fetchBookedTimes(date);
      } catch (error) {
        console.error("Error al consultar reservas:", error);
        const blockedSet = new Set(adminBlockedTimes);
        return filterPastTimeSlots(date, new Set(daySlots.filter(t => !blockedSet.has(t))));
      }

      const reservedTimes = new Set<string>([...bookedTimes, ...adminBlockedTimes]);
      const available = new Set<string>(daySlots.filter(t => !reservedTimes.has(t)));

      return filterPastTimeSlots(date, available);
    } catch (err) {
      console.error("Error al consultar disponibilidad en BD:", err);
      const blockedSet = new Set(getBlockedTimesForDate(date, activeOverrides));
      return filterPastTimeSlots(date, new Set(getSlotsForDate(date, activeOverrides).filter(t => !blockedSet.has(t))));
    }
  };

  // Función para cargar los horarios disponibles
  const loadAvailableSlots = async (date: string) => {
    if (!date) return;

    setIsLoadingSlots(true);
    try {
      const freshOverrides = await refreshScheduleOverrides();
      const available = await checkGoogleCalendarAvailability(date, freshOverrides);
      setAvailableSlots(available);
    } catch (error) {
      console.error("Error al cargar horarios disponibles:", error);
    } finally {
      setIsLoadingSlots(false);
    }
  };

  // Efecto para cargar los horarios cuando cambia la fecha
  useEffect(() => {
    if (formData.date) {
      loadAvailableSlots(formData.date);
    }
  }, [formData.date]);

  const nextStep = async () => {
    if (currentStep < stepFields.length && await trigger(currentFields)) setCurrentStep(currentStep + 1);
  };

  const prevStep = () => {
    if (currentStep > 1) setCurrentStep(currentStep - 1);
  };

  const onSubmit = async (data: BookingFormData) => {
    setIsSubmitting(true);

    try {
      // Verificar disponibilidad y bloqueos del admin una última vez antes de crear la reserva
      const freshOverrides = await refreshScheduleOverrides();
      const availableSlots = await checkGoogleCalendarAvailability(data.date, freshOverrides);
      if (!availableSlots.has(data.time)) {
        toast.error({
          text: "Horario no disponible",
          description: isDateClosedWithOverrides(data.date, freshOverrides)
            ? "Este día fue cerrado para citas. Por favor, selecciona otra fecha."
            : "Lo sentimos, este horario ya no está disponible. Por favor, selecciona otro horario.",
        });
        setIsSubmitting(false);
        return;
      }

      // Si tiene sesión iniciada, confirma contra Supabase Auth que siga válida antes de guardar la cita.
      let verifiedUserId: string | undefined;
      if (accountUserId) {
        const validation = await revalidate();
        if (!validation.session) {
          handleSignedOut();
          toast.warning({
            text: "Tu sesión ya no es válida",
            description: "Inicia sesión de nuevo o continúa como invitado para confirmar tu cita.",
          });
          return;
        }
        verifiedUserId = validation.session.user.id;
      }

      // Insert into Supabase
      const { data: createdReservations, error: supabaseError } = await supabase
        .from("reservations")
        .insert([
          {
            services: data.services,
            date: data.date,
            time: data.time,
            customer_name: data.name,
            phone: data.phone,
            email: data.email,
            status: "confirmed",
            ...(verifiedUserId && { user_id: verifiedUserId }),
          },
        ])
        .select("id");

      if (supabaseError) {
        toast.error({
          text: "Upps, algo salió mal",
          description: "No se pudo crear tu reserva. Por favor, intenta nuevamente.",
        });
        return;
      }

      // Correo de confirmación (Resend). La reserva ya está guardada, así que un fallo
      // aquí no debe romper el flujo: se registra y el recordatorio sigue su curso.
      const reservationId = createdReservations?.[0]?.id;
      // Con cuenta actualizamos el perfil (útil cuando el cliente entró con Google y aún no tenía teléfono).
      if (verifiedUserId) {
        void supabase
          .from("profiles")
          .update({ full_name: data.name.trim(), phone: data.phone })
          .eq("id", verifiedUserId);
      } else if (data.rememberContact && reservationId) {
        void rememberBookingContact(data.email, data.phone, reservationId);
      } else {
        forgetBookingContact(data.email);
      }

      if (reservationId) {
        supabase.functions
          .invoke("send-confirmation-email", { body: { reservationId } })
          .catch(emailError => console.error("No se pudo enviar el correo de confirmación:", emailError));
      }

      // Crear evento en Google Calendar usando la función edge
      const timeMatch = data.time.match(/(\d+):(\d+)\s*(AM|PM)/);
      if (!timeMatch) {
        throw new Error("Formato de hora inválido");
      }

      const [hours, minutes, period] = timeMatch.slice(1);
      const hour = parseInt(hours) + (period === "PM" && hours !== "12" ? 12 : 0);
      const minute = parseInt(minutes);

      // Asegurarnos de que la fecha se mantenga exactamente como la seleccionó el usuario
      const [year, month, day] = data.date.split("-").map(Number);

      // Crear la fecha de inicio
      const startDateTime = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00`;

      // Crear la fecha de fin (1 hora después)
      const endHour = (hour + 1) % 24;
      const endDateTime = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T${String(endHour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00`;

      const event = {
        summary: `Cita: ${data.services.join(", ")}`,
        description: `Cliente: ${data.name}\nTeléfono: ${data.phone}`,
        ...(data.services.includes(DESVANECIDO_LAVADO_AUTO) && {
          colorId: DESVANECIDO_LAVADO_AUTO_CALENDAR_COLOR_ID,
        }),
        start: {
          dateTime: startDateTime,
          timeZone: "America/Mexico_City",
        },
        end: {
          dateTime: endDateTime,
          timeZone: "America/Mexico_City",
        },
      };

      try {
        const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/store-google-token`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
          },
          body: JSON.stringify({
            action: "create_event",
            reservationId,
            event_data: event,
          }),
        });

        if (!response.ok) {
          const errorData = await response.json();
          const errorMessage = typeof errorData.error === 'object' 
              ? errorData.error.message || JSON.stringify(errorData.error)
              : errorData.error;

          console.error("Error creating Google Calendar event:", errorMessage);
          if (errorMessage && errorMessage.includes('ADMIN_REAUTH_REQUIRED')) {
            toast.warning({
              text: "Reserva creada con advertencia",
              description: "La reserva se guardó, pero hay un problema con la sincronización de Google. Contacta al administrador.",
            });
          } else {
            toast.warning({
              text: "Reserva creada, pero hubo un error al sincronizar",
              description: "Tu reserva se guardó, pero no pudo aparecer en el calendario. Contacta al administrador.",
            });
          }
        } else {
          const result = await response.json();
          console.log("Evento creado exitosamente:", result);
        }

      } catch (calendarError) {
        console.error("Error creating Google Calendar event:", calendarError);
        toast.warning({
          text: "Reserva creada, pero hubo un error al sincronizar",
          description: "Tu reserva se guardó, pero no pudo aparecer en el calendario. Contacta al administrador.",
        });
      }

      clearBookingDraft();
      celebrateBooking();

      toast.success({
        text: "¡Reserva confirmada! 🔥",
        description: verifiedUserId
          ? "Al finalizar tu cita, pide a tu barbero que escanee tu QR o registre tu visita para sumar tu sello."
          : visitCardEnabled
            ? "Tu cita ha sido agendada. Crea tu cuenta con este correo para sumar el sello de esta visita."
            : "Tu cita ha sido agendada. ¡Te vemos en Master Cuts!",
      });

      onClose();
      setCurrentStep(1);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Error desconocido";
      toast.error({
        text: "Upps, algo salió mal",
        description: `Ocurrió un error inesperado: ${errorMessage}. Por favor, intenta nuevamente.`,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const openWhatsApp = () => {
    const phoneNumber = "5212462021022";
    const message = encodeURIComponent(
      `¡Hola! 👋\n\nEstoy interesado en agendar una cita después de las 8:00 PM.\n\n📅 Fecha deseada: ${formData.date || 'Por definir'}\n💇‍♂️ Servicios: ${formData.services?.join(', ') || 'Por definir'}\n\n¿Hay disponibilidad?`
    );
    const whatsappUrl = `https://wa.me/${phoneNumber}?text=${message}`;
    window.open(whatsappUrl, '_blank');
  };

  const handleSignedOut = () => {
    setValue("email", "");
    setValue("name", "");
    setValue("phone", "");
    setValue("rememberContact", false);
    setStep4AuthMode(null);
  };

  const handleContinueAsGuestWithContact = (contact: PendingSignupContact) => {
    if (contact.email) setValue("email", contact.email, { shouldValidate: true });
    if (contact.name) setValue("name", contact.name, { shouldValidate: true });
    if (contact.phone) setValue("phone", contact.phone, { shouldValidate: true });
  };

  const isCheckingStep4Session =
    visitCardEnabled && currentStep === 4 && (isSessionLoading || (isVerifyingStep4Session && Boolean(accountSession)));
  const isAuthScreenOpen =
    visitCardEnabled && currentStep === 4 && !isCheckingStep4Session && !accountSession && step4AuthMode !== null;
  const hasCompleteAccountContact =
    Boolean(accountUserId) &&
    bookingFormSchema.shape.email.safeParse(formData.email).success &&
    bookingFormSchema.shape.name.safeParse(formData.name).success &&
    bookingFormSchema.shape.phone.safeParse(formData.phone).success;

  const handleCloseModal = () => {
    clearBookingDraft();
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-x-0 top-0 z-50 flex h-dvh items-center justify-center bg-[#14151f]/65 p-2 backdrop-blur-md [container-name:booking-viewport] [container-type:size] sm:p-4">
      <Card className="flex max-h-[calc(100dvh-1rem)] w-full max-w-2xl flex-col overflow-hidden border-white/15 bg-[#22232c] shadow-[0_24px_64px_-12px_rgba(0,0,0,0.75)] before:hidden sm:max-h-[90dvh]">
        <form className="flex min-h-0 flex-col" noValidate onSubmit={event => {
          event.preventDefault();
          if (currentStep < stepFields.length) {
            void nextStep();
          } else if (!isSubmitting && !isAuthScreenOpen && !isCheckingStep4Session) {
            void handleSubmit(onSubmit)(event);
          }
        }}>
          <CardHeader className="relative shrink-0 space-y-2 border-b border-white/10 px-10 py-3 booking-roomy:py-3.5 sm:space-y-2.5 sm:px-6 sm:py-5">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Cerrar formulario"
              onClick={handleCloseModal}
              className="absolute top-2 right-2 cursor-pointer text-gray-400 hover:bg-white/10 hover:text-white sm:top-4 sm:right-4"
            >
              <X className="h-4 w-4" />
            </Button>

            <h2 className="text-center font-anton text-xl leading-none tracking-wider text-white uppercase booking-roomy:text-2xl sm:text-3xl">
              Reserva tu cita
            </h2>
            <div className="flex items-center gap-3 sm:block">
              <CardDescription className="shrink-0 text-center text-xs font-medium text-gray-300 booking-roomy:text-sm sm:text-sm">
                Paso {currentStep} de {stepFields.length}
                <span className="hidden text-gray-400 sm:inline"> · ¡Vamos a que te veas genial!</span>
              </CardDescription>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10 sm:mt-3 sm:h-2">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-urban-purple to-spray-orange transition-all duration-300"
                  style={{ width: `${(currentStep / stepFields.length) * 100}%` }}
                ></div>
              </div>
            </div>
          </CardHeader>

          <CardContent ref={contentRef} className="min-h-0 overflow-y-auto overscroll-contain px-3 py-2 booking-roomy:px-4 booking-roomy:py-2.5 sm:px-6 sm:pt-6 sm:pb-8">
            {/* Step 1: Service Selection */}
            {currentStep === 1 && (
              <div className="animate-fade-in space-y-3 booking-roomy:space-y-4 sm:space-y-6">
                <div className="text-center">
                  <div className="mx-auto mb-4 hidden h-16 w-16 items-center justify-center rounded-full bg-gradient-to-r from-spray-orange to-electric-blue sm:flex">
                    <Calendar className="h-8 w-8 text-white" />
                  </div>
                  <h3 className="text-lg font-bold text-white booking-roomy:text-xl sm:mb-2 sm:text-2xl">Elige tus servicios</h3>
                  <p className="hidden text-white sm:block">¿Qué estilos vamos a elegir hoy?</p>
                </div>

                <div className="space-y-4">
                  {/* Servicios seleccionados */}
                  {formData.services && formData.services.length > 0 ? (
                    <div className="space-y-3">
                      {formData.services.map((serviceName) => {
                        const service = services.find(s => s.name === serviceName);
                        return (
                          <div key={serviceName} className="flex items-center justify-between rounded-lg border border-gray-600 bg-graffiti-dark p-4">
                            <div>
                              <h5 className="font-bold text-white uppercase">{serviceName}</h5>
                              <div className="flex items-center gap-4 text-sm text-gray-400">
                                <span>${service?.price} MXN</span>
                                <span>{service?.duration}</span>
                              </div>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => removeService(serviceName)}
                              className="text-red-400 hover:text-red-300 hover:bg-red-400/10"
                            >
                              <X className="h-4 w-4" />
                            </Button>
                          </div>
                        );
                      })}
                      
                      {/* Total */}
                      <div className="rounded-lg border border-spray-orange/30 bg-spray-orange/5 p-3">
                        <div className="flex justify-between items-center">
                          <span className="text-white font-medium">Total:</span>
                          <span className="text-spray-orange font-bold text-lg">${getTotalPrice()} MXN</span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="p-3 text-center text-sm text-gray-400 sm:p-8 sm:text-base">
                      <Calendar className="mx-auto mb-4 hidden h-12 w-12 opacity-50 sm:block" />
                      <p>No has seleccionado ningún servicio</p>
                    </div>
                  )}

                  <ServicePicker
                    services={services.filter(service => !excludedServices.includes(service.name) && !formData.services.includes(service.name))}
                    onSelect={addService}
                  />

                  {errors.services && <p className="mt-1 text-sm text-red-500">{errors.services.message}</p>}
                </div>
              </div>
            )}

            {/* Step 2: Date Selection */}
            {currentStep === 2 && (
              <div className="animate-fade-in space-y-2.5 sm:space-y-6">
                <div className="text-center">
                  <div className="mx-auto mb-4 hidden h-16 w-16 items-center justify-center rounded-full bg-gradient-to-r from-neon-green to-urban-purple sm:flex">
                    <User className="h-8 w-8 text-white" />
                  </div>
                  <h3 className="text-lg font-bold text-white booking-roomy:text-xl sm:mb-2 sm:text-2xl">Selecciona tu fecha</h3>
                </div>

                <div className="space-y-2.5 sm:space-y-4">
                  {(() => {
                    const closedGroups = getMergedUpcomingClosedDateGroups(scheduleOverrides);
                    if (closedGroups.length === 0) return null;
                    return (
                      <div className="flex justify-center">
                        <ClosedDatesNotice groups={closedGroups} />
                      </div>
                    );
                  })()}

                  <CalendarComponent
                    value={formData.date}
                    onChange={(date) => {
                      setValue("date", date, { shouldValidate: true });
                      setValue("time", "");
                    }}
                    minDate={toDateKey(new Date())}
                    overrides={scheduleOverrides}
                  />

                  {errors.date && <p className="mt-1 text-sm text-red-500">{errors.date.message}</p>}
                </div>
              </div>
            )}

            {/* Step 3: Time Selection */}
            {currentStep === 3 && (
              <div className="animate-fade-in space-y-3 sm:space-y-6">
                <div className="text-center">
                  <div className="mx-auto mb-4 hidden h-16 w-16 items-center justify-center rounded-full bg-gradient-to-r from-hot-pink to-spray-orange sm:flex">
                    <Clock className="h-8 w-8 text-white" />
                  </div>
                  <h3 className="mb-1 text-lg font-bold text-white booking-roomy:text-xl sm:mb-2 sm:text-2xl">Selecciona tu hora</h3>
                  <p className="text-xs text-white sm:text-base">
                    {(() => {
                      if (!formData.date) return "Horarios disponibles (citas de 1 hora)";
                      const specialSchedule = getSpecialSchedule(formData.date);
                      if (specialSchedule) {
                        return `Horario especial: ${specialSchedule.hours} (citas de 1 hora)`;
                      }
                      const selectedDate = new Date(formData.date + "T00:00:00");
                      const isSunday = selectedDate.getDay() === 0;
                      if (isSunday) {
                        return "Horarios de domingo: 11:00 AM - 5:00 PM (citas de 1 hora)";
                      }
                      // Viernes usa horario estándar
                      return "Horarios disponibles (citas de 1 hora)";
                    })()} 
                  </p>
                </div>

                {isLoadingSlots ? (
                  <div className="text-center text-white">Cargando horarios disponibles...</div>
                ) : (
                  <div className="space-y-3 sm:space-y-4">
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
                      {(() => {
                        // Determinar qué horarios mostrar según el día seleccionado
                        if (!formData.date) return STANDARD_TIME_SLOTS;
                        return getSlotsForDate(formData.date);
                      })().map(time => {
                        const isAvailable = availableSlots.has(time);
                        const isBlockedByAdmin = formData.date
                          ? getBlockedTimesForDate(formData.date, scheduleOverrides).includes(time)
                          : false;
                        return (
                          <Button
                            key={time}
                            type="button"
                            variant={formData.time === time ? "default" : "outline"}
                            onClick={() => isAvailable && setValue("time", time)}
                            disabled={!isAvailable}
                            className={`${
                              formData.time === time
                                ? "bg-gradient-to-r from-spray-orange to-electric-blue text-white"
                                : isAvailable
                                  ? "border-gray-600 text-gray-300 hover:border-spray-orange hover:text-spray-orange"
                                  : "cursor-not-allowed border-gray-600 text-gray-500 opacity-50"
                            } h-9 cursor-pointer px-2 transition-all duration-300 booking-roomy:h-10 sm:h-10 sm:px-4`}
                          >
                            {time}
                            {!isAvailable && (isBlockedByAdmin ? " (No disp.)" : " (Ocupado)")}
                          </Button>
                        );
                      })}
                    </div>
                    
                    {/* Botón de WhatsApp para horarios después de 8:00 PM (solo en días normales) */}
                    {(() => {
                      if (!formData.date) return null;
                      const selectedDate = new Date(formData.date + "T00:00:00");
                      const isSunday = selectedDate.getDay() === 0;

                      // Solo mostrar el botón de WhatsApp en días normales sin bloqueos
                      if (
                        isSunday ||
                        getSpecialSchedule(formData.date) ||
                        isDateClosedWithOverrides(formData.date, scheduleOverrides) ||
                        getBlockedTimesForDate(formData.date, scheduleOverrides).length > 0
                      ) {
                        return null;
                      }
                      
                      return (
                        <div className="mt-3 border-t border-gray-600/30 pt-2 sm:mt-6 sm:pt-4">
                          <div className="text-center mb-2">
                            <p className="text-xs text-gray-400">¿Necesitas una cita después de las 8:00 PM?</p>
                          </div>
                          <Button
                            type="button"
                            onClick={openWhatsApp}
                            className="w-full bg-gradient-to-r from-green-500 to-green-600 text-white hover:from-green-600 hover:to-green-700 transition-all duration-300 flex items-center justify-center gap-2 text-sm py-2"
                          >
                            <MessageCircle className="h-4 w-4" />
                            Consultar disponibilidad por WhatsApp
                          </Button>
                        </div>
                      );
                    })()} 
                  </div>
                )}
                {errors.time && <p className="mt-1 text-sm text-red-500">{errors.time.message}</p>}
              </div>
            )}

            <div hidden={currentStep !== 4}>
              {isCheckingStep4Session ? (
                <p role="status" className="py-10 text-center text-sm text-gray-300">
                  Verificando tu sesión…
                </p>
              ) : (
                <div className="space-y-3.5 sm:space-y-4">
                  {visitCardEnabled && currentStep === 4 && (
                    <AccountChoice
                      session={accountSession}
                      authMode={step4AuthMode}
                      holderName={formData.name}
                      holderPhone={formData.phone}
                      hasCompleteContact={hasCompleteAccountContact}
                      onAuthModeChange={mode => {
                        if (mode) saveBookingDraft({ services: formData.services, date: formData.date, time: formData.time });
                        setStep4AuthMode(mode);
                      }}
                      onBeforeRedirect={() => saveBookingDraft({ services: formData.services, date: formData.date, time: formData.time })}
                      onSignedOut={handleSignedOut}
                      onContinueAsGuestWithContact={handleContinueAsGuestWithContact}
                    />
                  )}

                  {!isAuthScreenOpen && (
                    <>
                      {accountUserId ? (
                        isLoadingProfile && !hasCompleteAccountContact ? (
                          <p role="status" className="py-4 text-center text-sm text-gray-300">
                            Cargando tus datos guardados…
                          </p>
                        ) : !hasCompleteAccountContact ? (
                          <ContactFields form={form} isActive={currentStep === 4} lockedEmail={accountEmail} />
                        ) : null
                      ) : (
                        <ContactFields form={form} isActive={currentStep === 4} />
                      )}

                      {currentStep === 4 && (
                        <BookingSummary services={formData.services} date={formData.date} time={formData.time} />
                      )}

                      {visitCardEnabled && currentStep === 4 && accountSession && <StampReminderBanner />}
                    </>
                  )}
                </div>
              )}
            </div>
          </CardContent>

          <CardFooter className="shrink-0 justify-between gap-2 border-t border-gray-600 px-3 py-2 booking-roomy:px-4 booking-roomy:py-2.5 sm:border-t-0 sm:px-6 sm:pt-0 sm:pb-6">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (isAuthScreenOpen) {
                  setStep4AuthMode(null);
                } else {
                  prevStep();
                }
              }}
              disabled={currentStep === 1}
              className="h-11 cursor-pointer border-gray-600 text-gray-300 uppercase hover:border-spray-orange hover:text-spray-orange disabled:opacity-50 booking-roomy:h-12 booking-roomy:text-sm sm:h-10"
            >
              <ChevronLeft className="mr-1 h-4 w-4" />
              Atrás
            </Button>

            {currentStep < stepFields.length ? (
              <Button
                key="next-step"
                type="button"
                onClick={nextStep}
                disabled={!isCurrentStepValid}
                className={`h-11 cursor-pointer bg-gradient-to-r from-spray-orange to-electric-blue text-white uppercase hover:from-electric-blue hover:to-spray-orange disabled:cursor-not-allowed disabled:opacity-50 booking-roomy:h-12 booking-roomy:text-sm sm:h-10 ${
                  !isCurrentStepValid ? "opacity-50" : ""
                }`}
              >
                Siguiente
                <ChevronRight className="ml-1 h-4 w-4" />
              </Button>
            ) : !isAuthScreenOpen ? (
              <Button
                key="confirm-booking"
                type="submit"
                disabled={!isCurrentStepValid || isSubmitting || isCheckingStep4Session}
                className={`h-11 bg-gradient-to-r from-neon-green to-urban-purple font-bold text-white uppercase hover:from-urban-purple hover:to-neon-green disabled:cursor-not-allowed disabled:opacity-50 booking-roomy:h-12 booking-roomy:text-sm sm:h-10 ${
                  !isCurrentStepValid || isSubmitting || isCheckingStep4Session ? "opacity-50" : ""
                }`}
              >
                {isSubmitting ? "Creando cita..." : "Confirmar cita 🔥"}
              </Button>
            ) : null}
          </CardFooter>
        </form>
      </Card>
    </div>
  );
};
