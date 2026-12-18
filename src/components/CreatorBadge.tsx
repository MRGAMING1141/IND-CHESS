interface CreatorBadgeProps {
  size?: number;
  className?: string;
}

export function CreatorBadge({ size = 16, className = '' }: CreatorBadgeProps) {
  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 align-middle ${className}`}
      title="IND Chess Content Creator · +40,000 Coins & +3,000 Gems/month"
      aria-label="Content Creator badge"
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <path
          d="M12 2L14.6 4.4L18.1 4.1L19.4 7.4L22.3 9.5L21.3 12.9L22.3 16.3L19.4 18.4L18.1 21.7L14.6 21.4L12 23.8L9.4 21.4L5.9 21.7L4.6 18.4L1.7 16.3L2.7 12.9L1.7 9.5L4.6 7.4L5.9 4.1L9.4 4.4L12 2Z"
          fill="#E8B400"
        />
        <path
          d="M8.4 12.6L10.8 15.1L16 9.6"
          stroke="#0F0F0F"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
