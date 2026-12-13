import { InstallAppButton } from "@/components/InstallAppButton";

export const Footer = () => {
  return (
    <footer className="py-12">
      <div className="flex flex-col items-center gap-y-3 text-center text-sm text-gray-400">
        <InstallAppButton target="main" variant="subtle" label="Agregar Master Cuts al teléfono" />
        <div className="mt-2 flex flex-col gap-y-1.5">
          <span>✂️🔥 Master Cuts Barbería 🔥✂️</span>
          <p>© {new Date().getFullYear()} Bloom - Todos los derechos reservados.</p>
          <p className="text-xs text-gray-500">Desarrollado por IFerretAI</p>
        </div>
      </div>
    </footer>
  );
};
