/** Purchase Hub logo: white shopping cart in a ring on a blue-lavender tile. */
export default function Logo({ size = 34 }: { size?: number }) {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <radialGradient id="logo-bg" cx="50%" cy="35%" r="75%">
          <stop offset="0" stopColor="#8d93d6" />
          <stop offset="1" stopColor="#4a51a3" />
        </radialGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#logo-bg)" />
      <circle cx="32" cy="32" r="23" fill="none" stroke="#fff" strokeWidth="2.6" />
      <g fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <path d="M18 22h4l5 15h14l3-10H23.5" />
        <path d="M28 27.5h14M27.5 32.5h13M32 25v12M37 25v12" strokeWidth="1.6" />
      </g>
      <circle cx="28.5" cy="42.5" r="2.6" fill="#fff" />
      <circle cx="39.5" cy="42.5" r="2.6" fill="#fff" />
    </svg>
  );
}
