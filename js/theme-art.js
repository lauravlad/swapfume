// SWAPFUME THEME ART: Katsushika Hokusai (woodblock waves). Theme id: hokusai
// Replaced every week by the style agent (themes/WEEKLY-STYLE-AGENT.md), together with css/theme.css.
// Four small inline SVGs for the welcome page: two members (drawn, never real people) and the two
// bottles they swap. Rules: viewBox 0 0 64 64 for avatars (with class="avatar"), 0 0 36 60 for bottles,
// aria-hidden="true", unique gradient ids, no external images, no scripts.
(function () {
  // Behind each portrait: pale woodblock sky, one kasumi cloud band and a row of seigaiha waves.
  const SKY = (id, cloudX) => `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F6F3EA"/><stop offset="1" stop-color="#C9DCE6"/></linearGradient></defs>
      <rect width="64" height="64" fill="url(#${id})"/>
      <rect x="${cloudX}" y="9" width="26" height="5" rx="2.5" fill="#E6D3A8"/>
      <g fill="#F1EDE2" stroke="#1D4A72" stroke-width="1"><path d="M-4 50a6 6 0 0 1 12 0v14h-12z"/><path d="M8 50a6 6 0 0 1 12 0v14h-12z"/><path d="M20 50a6 6 0 0 1 12 0v14h-12z"/><path d="M32 50a6 6 0 0 1 12 0v14h-12z"/><path d="M44 50a6 6 0 0 1 12 0v14h-12z"/><path d="M56 50a6 6 0 0 1 12 0v14h-12z"/></g>
      <g fill="none" stroke="#5B87AE" stroke-width=".8"><path d="M-1 50a3 3 0 0 1 6 0M11 50a3 3 0 0 1 6 0M23 50a3 3 0 0 1 6 0M35 50a3 3 0 0 1 6 0M47 50a3 3 0 0 1 6 0M59 50a3 3 0 0 1 6 0"/></g>`;
  window.SwapfumeTheme = {
    id: "hokusai",
    name: "Katsushika Hokusai",
    // Member 1: woman with long dark hair, in an indigo kimono with a white wave-crest pattern and a vermilion collar
    avatarLeft: `<svg class="avatar" viewBox="0 0 64 64" aria-hidden="true">${SKY("hkL", 34)}
      <path d="M15 34c0-14 7-21 17-21s17 7 17 21v20H15z" fill="#17202E" stroke="#0B1018" stroke-width="1"/>
      <g fill="none" stroke="#3A4658" stroke-width=".9" stroke-linecap="round"><path d="M18 36q-1 9 0 16"/><path d="M46 36q1 9 0 16"/><path d="M21 22q-3 6-3 12"/><path d="M43 22q3 6 3 12"/></g>
      <path d="M8 64c0-12 10-19 24-19s24 7 24 19z" fill="#1D4A72" stroke="#0B1018" stroke-width="1.1"/>
      <g fill="none" stroke="#F6F3EA" stroke-width=".9"><path d="M12 60a3 3 0 0 1 6 0M18 60a3 3 0 0 1 6 0M40 60a3 3 0 0 1 6 0M46 60a3 3 0 0 1 6 0M15 55a3 3 0 0 1 6 0M43 55a3 3 0 0 1 6 0"/></g>
      <path d="M24 46l8 9 8-9" fill="none" stroke="#B23A2C" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M26.5 45.5l5.5 6 5.5-6" fill="none" stroke="#F6F3EA" stroke-width="1.2" stroke-linejoin="round"/>
      <rect x="28" y="37" width="8" height="9" rx="3.5" fill="#F0DCC6" stroke="#5A4030" stroke-width=".6"/>
      <ellipse cx="32" cy="29" rx="10.5" ry="12" fill="#F7E6D4" stroke="#5A4030" stroke-width=".9"/>
      <path d="M21 28c1-9 6-13 12-13 7 0 11 5 11 11-6 0-12-2-16-7-1 4-4 7-7 9z" fill="#17202E" stroke="#0B1018" stroke-width=".8"/>
      <g fill="none" stroke="#3A4658" stroke-width=".8" stroke-linecap="round"><path d="M29 18q4 1 7 4"/><path d="M25 21q2-2 4-3"/></g>
      <path d="M26 30.6q1.8 1 3.6 0M34.4 30.6q1.8 1 3.6 0" fill="none" stroke="#17202E" stroke-width="1.2" stroke-linecap="round"/>
      <circle cx="25" cy="34" r="1.8" fill="#E8907E" opacity=".45"/><circle cx="39" cy="34" r="1.8" fill="#E8907E" opacity=".45"/>
      <path d="M30.4 35.8q1.6 1 3.2 0" fill="none" stroke="#B23A2C" stroke-width="1.4" stroke-linecap="round"/>
      <path d="M38 15.5l7 3" stroke="#B23A2C" stroke-width="1.6" stroke-linecap="round"/><circle cx="45.5" cy="18.7" r="1.4" fill="#E6D3A8" stroke="#8A6420" stroke-width=".5"/>
    </svg>`,
    // Member 2: person with dark curly hair and round glasses, in a persimmon haori over a pale robe
    avatarRight: `<svg class="avatar" viewBox="0 0 64 64" aria-hidden="true">${SKY("hkR", 4)}
      <path d="M8 64c0-12 10-19 24-19s24 7 24 19z" fill="#C8562F" stroke="#0B1018" stroke-width="1.1"/>
      <g fill="none" stroke="#E6D3A8" stroke-width=".9" stroke-linecap="round"><path d="M13 58l3-3 3 3 3-3M44 58l3-3 3 3 3-3"/></g>
      <path d="M25 46l7 10 7-10" fill="#F1EDE2" stroke="#0B1018" stroke-width="1" stroke-linejoin="round"/>
      <path d="M22 47l-2 17M42 47l2 17" stroke="#17202E" stroke-width="1.4"/>
      <rect x="28" y="37" width="8" height="9" rx="3.5" fill="#A06A48" stroke="#4A2E1E" stroke-width=".6"/>
      <ellipse cx="32" cy="29" rx="11" ry="12" fill="#B57C56" stroke="#4A2E1E" stroke-width=".9"/>
      <g fill="#17202E" stroke="#0B1018" stroke-width=".6"><circle cx="23" cy="22" r="5"/><circle cx="28" cy="17.5" r="5.2"/><circle cx="34" cy="16.5" r="5.2"/><circle cx="39.5" cy="19.5" r="5"/><circle cx="42" cy="24.5" r="3.6"/><circle cx="21.5" cy="26" r="3"/></g>
      <g fill="none" stroke="#5B6B82" stroke-width=".8" stroke-linecap="round"><path d="M25 18a1.6 1.6 0 1 1 1.6 1.6"/><path d="M34 15a1.6 1.6 0 1 1 1.6 1.6"/><path d="M40 21a1.4 1.4 0 1 1 1.4 1.4"/><path d="M21 24a1.3 1.3 0 1 1 1.3 1.3"/></g>
      <g fill="none" stroke="#17202E" stroke-width="1.3"><circle cx="27.3" cy="30" r="3.6"/><circle cx="36.7" cy="30" r="3.6"/><path d="M30.9 29.6h2.2"/></g>
      <path d="M26 30.4q1.3.9 2.6 0M35.4 30.4q1.3.9 2.6 0" fill="none" stroke="#17202E" stroke-width="1.1" stroke-linecap="round"/>
      <path d="M28.6 35.3q3.4 2.8 6.8 0" fill="none" stroke="#5A2418" stroke-width="1.4" stroke-linecap="round"/>
    </svg>`,
    // Left bottle: a rose in flat woodblock colour with firm key lines, a wave band at the base
    bottleLeft: `<svg viewBox="0 0 36 60" aria-hidden="true">
      <rect x="13" y="3" width="10" height="8" rx="1.5" fill="#1D4A72" stroke="#0B1018" stroke-width=".8"/><rect x="14.5" y="10" width="7" height="6" fill="#E6D3A8" stroke="#0B1018" stroke-width=".5"/>
      <rect x="4" y="15" width="28" height="42" rx="10" fill="#F6F3EA" stroke="#17202E" stroke-width="1.4"/>
      <path d="M5 49q3.5-3 7 0t7 0 7 0 6 0v1.5a9 9 0 0 1-8.5 5.5h-11A9 9 0 0 1 5 50z" fill="#9FC0D6" stroke="#1D4A72" stroke-width=".8"/>
      <path d="M18 50V34" stroke="#2E6234" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M18 45c-5-1-8-4-8-7 4 0 7 2 8 7z" fill="#4E8A52" stroke="#17202E" stroke-width=".6"/><path d="M18 41c4-1 7-3 7-6-4 0-6 2-7 6z" fill="#4E8A52" stroke="#17202E" stroke-width=".6"/>
      <circle cx="18" cy="28" r="7" fill="#D04A55" stroke="#17202E" stroke-width=".9"/>
      <g fill="none" stroke="#17202E" stroke-width=".8" stroke-linecap="round"><path d="M14 27c1-3 4-4.5 6.5-3.5"/><path d="M15.5 29c0-2.5 2-3.5 3.5-3 1.5.5 1.5 2.4 0 3"/><path d="M12 30.5c1.5 3 4 4 6 4s4.5-1 5.6-3.6"/></g>
      <path d="M14 24.5c1.4-1.6 3.8-2.2 6-1.2" stroke="#F2A3A8" stroke-width="1.3" fill="none" stroke-linecap="round"/>
      <rect x="7" y="19" width="2.5" height="22" rx="1.25" fill="#fff" fill-opacity=".8"/>
    </svg>`,
    // Right bottle: a vanilla pod with its pale flower, vermilion seal cap
    bottleRight: `<svg viewBox="0 0 36 60" aria-hidden="true">
      <rect x="12.5" y="2" width="11" height="9" rx="1.5" fill="#B23A2C" stroke="#0B1018" stroke-width=".8"/>
      <rect x="10" y="10" width="16" height="48" rx="5" fill="#F6F3EA" stroke="#17202E" stroke-width="1.4"/>
      <rect x="10.7" y="40" width="14.6" height="17.3" rx="4.3" fill="#E6D3A8"/>
      <path d="M10.7 44q2.4-2.4 4.9 0t4.9 0 4.8 0" fill="none" stroke="#1D4A72" stroke-width=".9"/>
      <path d="M16 15c-2 10-1.5 26 1 39 .6 2 2.4 2 2.6 0 1.2-13 .6-29-1.6-39-.5-1.6-1.6-1.6-2 0z" fill="#3E2A1C" stroke="#0B1018" stroke-width=".6"/>
      <path d="M17.2 18c-.8 10-.4 22 .9 33" stroke="#8A5A36" stroke-width=".9" fill="none" stroke-linecap="round"/>
      <path d="M18 15c1.5-2.5 4-3.5 6-2.5-1.5 2.4-3.6 3.2-6 2.5z" fill="#FBF3D6" stroke="#17202E" stroke-width=".6"/>
      <rect x="12.4" y="14" width="2.2" height="24" rx="1.1" fill="#fff" fill-opacity=".85"/>
    </svg>`,
  };
})();
