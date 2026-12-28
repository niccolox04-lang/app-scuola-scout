const PATHS = {
  close: 'M6 6l12 12M18 6L6 18',
  prev: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  gift: 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7S10 3 7.8 4 8.5 7 12 7zm0 0s2-4 4.200-3-.7 3-4.2 3z',
  photo: 'M4 7h4l1.500-2h5L16 7h4v12H4zM12 16a3.500 3.500 0 100-7 3.500 3.500 0 000 7z',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  all: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  back: 'M19 12H6M11 6l-6 6 6 6',
};

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  );
}

export function Heart({ filled }: { filled: boolean }) {
  return (
    <svg className="icon heart" data-filled={filled} viewBox="0 0 24 24" aria-hidden>
      <path d="M12 20S3.500 14.800 3.500 9A4.500 4.500 0 0112 6.800 4.500 4.500 0 0120.500 9c0 5.800-8.500 11-8.500 11z" />
    </svg>
  );
}
