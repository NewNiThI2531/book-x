interface PasswordStrengthMeterProps {
  password: string;
}

export function evaluatePasswordStrength(password: string): {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  barColor: string;
  textColor: string;
} {
  if (!password) {
    return { score: 0, label: '', barColor: 'bg-[#2C2C2E]', textColor: 'text-[#8E8E93]' };
  }
  let points = 0;
  if (password.length >= 8) points += 1;
  if (password.length >= 12) points += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) points += 1;
  if (/\d/.test(password)) points += 1;
  if (/[^a-zA-Z0-9]/.test(password)) points += 1;

  if (password.length < 8 || points <= 1) {
    return { score: 1, label: 'อ่อน (ควรอย่างน้อย 8 ตัว)', barColor: 'bg-rose-500', textColor: 'text-rose-400' };
  }
  if (points === 2) {
    return { score: 2, label: 'พอใช้', barColor: 'bg-amber-400', textColor: 'text-amber-300' };
  }
  if (points === 3 || points === 4) {
    return { score: 3, label: 'ดี', barColor: 'bg-sky-400', textColor: 'text-sky-300' };
  }
  return { score: 4, label: 'แข็งแรงมาก', barColor: 'bg-emerald-400', textColor: 'text-emerald-300' };
}

export function PasswordStrengthMeter({ password }: PasswordStrengthMeterProps) {
  if (!password) return null;
  const { score, label, barColor, textColor } = evaluatePasswordStrength(password);

  return (
    <div className="mt-1.5 space-y-1 animate-fade-in">
      <div className="grid grid-cols-4 gap-1">
        {[1, 2, 3, 4].map((step) => (
          <div
            key={step}
            className={`h-1 rounded-full transition-colors duration-200 ${
              step <= score ? barColor : 'bg-[#2C2C2E]'
            }`}
          />
        ))}
      </div>
      <div className="flex items-center justify-between text-[10px]">
        <span className="text-[#8E8E93]">ความปลอดภัยรหัสผ่าน</span>
        <span className={`font-medium ${textColor}`}>{label}</span>
      </div>
    </div>
  );
}
