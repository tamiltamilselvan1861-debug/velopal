interface EmptyStateDoodleProps {
  className?: string;
}

export function EmptyStateDoodle({ className = '' }: EmptyStateDoodleProps) {
  return (
    <svg
      viewBox="0 0 220 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`pointer-events-none select-none ${className}`}
    >
      {/* Left 4-point sparkle */}
      <path
        d="M34 26L38 38L50 42L38 46L34 58L30 46L18 42L30 38L34 26Z"
        fill="#FFD93D"
        opacity="0.92"
      />
      {/* Top-right pink star */}
      <path
        d="M182 14L185 24L195 27L185 30L182 40L179 30L169 27L179 24L182 14Z"
        fill="#FF4D8D"
        opacity="0.88"
      />
      {/* Bottom-left mint diamond */}
      <path
        d="M52 92L56 100L64 104L56 108L52 116L48 108L40 104L48 100L52 92Z"
        fill="#2DE2A6"
        opacity="0.86"
      />
      {/* Right sky dot */}
      <circle cx="196" cy="86" r="5" fill="#4DB8FF" opacity="0.88" />
      <circle cx="164" cy="98" r="3" fill="#FFD93D" opacity="0.82" />
      {/* Top violet dot */}
      <circle cx="62" cy="18" r="3.5" fill="#7C5CFF" opacity="0.8" />
      {/* Playful squiggle left */}
      <path
        d="M14 78C20 70 28 84 36 74"
        stroke="#FF8A3D"
        strokeWidth="2.5"
        strokeLinecap="round"
        opacity="0.72"
      />
      {/* Playful squiggle right */}
      <path
        d="M174 60C182 52 190 66 198 56"
        stroke="#2DE2A6"
        strokeWidth="2.5"
        strokeLinecap="round"
        opacity="0.72"
      />
    </svg>
  );
}
