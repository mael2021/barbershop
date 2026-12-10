import { cn } from "@/lib/utils";

type MasterCutsWordmarkProps = {
  masterClassName: string;
  cutsClassName: string;
};

export const MasterCutsWordmark = ({ masterClassName, cutsClassName }: MasterCutsWordmarkProps) => (
  <>
    <span
      className={cn(
        "bg-gradient-to-r from-electric-blue via-neon-green to-hot-pink bg-clip-text text-transparent",
        masterClassName
      )}
    >
      Master
    </span>{" "}
    <span className={cn("text-white", cutsClassName)}>Cuts</span>
  </>
);
