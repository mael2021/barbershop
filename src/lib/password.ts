export const passwordChecks = [
  { id: "length", label: "Mínimo 8 caracteres", test: (value: string) => value.length >= 8 },
  { id: "number", label: "Un número", test: (value: string) => /\d/.test(value) },
  { id: "special", label: "Un carácter especial (!@#$…)", test: (value: string) => /[^A-Za-z0-9\s]/.test(value) },
] as const;

export const validateNewPassword = (password: string): string => {
  if (password.length < 8) return "La contraseña debe tener al menos 8 caracteres.";
  if (!/\d/.test(password)) return "La contraseña debe incluir al menos un número.";
  if (!/[^A-Za-z0-9\s]/.test(password)) return "La contraseña debe incluir al menos un carácter especial (ej. !@#$%*).";
  return "";
};
