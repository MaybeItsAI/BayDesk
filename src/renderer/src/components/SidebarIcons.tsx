import React from "react";

interface NavIconProps {
  active?: boolean;
  className?: string;
}

export const DashboardNavIcon: React.FC<NavIconProps> = ({
  active = false,
  className = "h-[18px] w-[18px]",
}) =>
  active ? (
    <svg
      viewBox="0 0 20 20"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <rect x="2.5" y="2.5" width="6.5" height="8.5" rx="1.75" />
      <rect x="2.5" y="12.75" width="6.5" height="4.75" rx="1.75" />
      <rect x="11" y="2.5" width="6.5" height="4.75" rx="1.75" />
      <rect x="11" y="9" width="6.5" height="8.5" rx="1.75" />
    </svg>
  ) : (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <rect x="3" y="3" width="5.75" height="7.75" rx="1.5" />
      <rect x="3" y="12.75" width="5.75" height="4.25" rx="1.5" />
      <rect x="11.25" y="3" width="5.75" height="4.25" rx="1.5" />
      <rect x="11.25" y="9.25" width="5.75" height="7.75" rx="1.5" />
    </svg>
  );

export const CoursesNavIcon: React.FC<NavIconProps> = ({
  active = false,
  className = "h-[18px] w-[18px]",
}) =>
  active ? (
    <svg
      viewBox="0 0 20 20"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M9.6 3.55a.8.8 0 0 1 .8 0l6.6 3.7a.8.8 0 0 1 0 1.4L10.4 12.35a.8.8 0 0 1-.8 0L3 8.65a.8.8 0 0 1 0-1.4l6.6-3.7Z" />
      <path
        d="M3.2 11.45 9.6 15a.8.8 0 0 0 .8 0l6.4-3.55"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M3.2 14.45 9.6 18a.8.8 0 0 0 .8 0l6.4-3.55"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.7"
      />
    </svg>
  ) : (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M10 3.4 16.8 7.2 10 11 3.2 7.2 10 3.4Z" />
      <path d="M3.2 10.6 10 14.4 16.8 10.6" />
      <path d="M3.2 14 10 17.8 16.8 14" />
    </svg>
  );

export const TimelineNavIcon: React.FC<NavIconProps> = ({
  active = false,
  className = "h-[18px] w-[18px]",
}) => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
    <line
      x1="5.2"
      y1="3.5"
      x2="5.2"
      y2="16.5"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      opacity="0.45"
    />
    <circle
      cx="5.2"
      cy="5.2"
      r="2"
      fill={active ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.5"
    />
    <circle
      cx="5.2"
      cy="10"
      r="2"
      fill={active ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.5"
    />
    <circle
      cx="5.2"
      cy="14.8"
      r="2"
      fill={active ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.5"
    />
    <line x1="9.2" y1="5.2" x2="16.5" y2="5.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    <line x1="9.2" y1="10" x2="14.5" y2="10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    <line x1="9.2" y1="14.8" x2="16" y2="14.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export const CalendarNavIcon: React.FC<NavIconProps> = ({
  active = false,
  className = "h-[18px] w-[18px]",
}) =>
  active ? (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M6.75 2.4v2.6M13.25 2.4v2.6"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        fill="currentColor"
        d="M5.25 4h9.5A2.75 2.75 0 0 1 17.5 6.75v.85h-15v-.85A2.75 2.75 0 0 1 5.25 4Z"
      />
      <path
        fill="currentColor"
        d="M2.5 9.1h15v5.65A2.75 2.75 0 0 1 14.75 17.5h-9.5A2.75 2.75 0 0 1 2.5 14.75V9.1Z"
      />
    </svg>
  ) : (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <rect x="3" y="4.25" width="14" height="12.75" rx="2.5" />
      <path d="M6.75 2.5v3M13.25 2.5v3M3 8.25h14" />
    </svg>
  );

export const FilesNavIcon: React.FC<NavIconProps> = ({
  active = false,
  className = "h-[18px] w-[18px]",
}) =>
  active ? (
    <svg
      viewBox="0 0 20 20"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M2.25 6A2.5 2.5 0 0 1 4.75 3.5h3.2c.68 0 1.32.32 1.72.87l.68.93c.16.22.42.35.7.35h4.2A2.5 2.5 0 0 1 17.75 8.15v6.6a2.5 2.5 0 0 1-2.5 2.5H4.75a2.5 2.5 0 0 1-2.5-2.5V6Z" />
    </svg>
  ) : (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M2.75 6.25A2.25 2.25 0 0 1 5 4h3.1c.55 0 1.07.26 1.4.7l.75 1c.19.25.49.4.8.4H15a2.25 2.25 0 0 1 2.25 2.25v6.4A2.25 2.25 0 0 1 15 17H5a2.25 2.25 0 0 1-2.25-2.25v-8.5Z" />
    </svg>
  );

export const ProfileNavIcon: React.FC<NavIconProps> = ({
  active = false,
  className = "h-[18px] w-[18px]",
}) =>
  active ? (
    <svg
      viewBox="0 0 20 20"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <circle cx="10" cy="6.5" r="3.5" />
      <path d="M3.25 16.5c.45-3 3-5 6.75-5s6.3 2 6.75 5a1 1 0 0 1-.98 1.15H4.23a1 1 0 0 1-.98-1.15Z" />
    </svg>
  ) : (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <circle cx="10" cy="6.75" r="3.25" />
      <path d="M3.75 16.75c.6-2.75 3.05-4.5 6.25-4.5s5.65 1.75 6.25 4.5" />
    </svg>
  );

const SETTINGS_OUTER_PATH =
  "M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915Z";

export const SettingsNavIcon: React.FC<NavIconProps> = ({
  active = false,
  className = "h-[18px] w-[18px]",
}) =>
  active ? (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d={`${SETTINGS_OUTER_PATH} M12 8.75a3.25 3.25 0 1 0 0 6.5 3.25 3.25 0 0 0 0-6.5Z`}
      />
    </svg>
  ) : (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d={SETTINGS_OUTER_PATH} />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
