// SWAPFUME THEME ART: Vincent van Gogh (Saint-Rémy night skies). Theme id: van-gogh
// Replaced every week by the style agent (themes/WEEKLY-STYLE-AGENT.md), together with css/theme.css.
// Four small inline SVGs for the welcome page: two members (drawn, never real people) and the two
// bottles they swap. Rules: viewBox 0 0 64 64 for avatars (with class="avatar"), 0 0 36 60 for bottles,
// aria-hidden="true", unique gradient ids, no external images, no scripts.
(function () {
  // A small swirling night sky behind each portrait: cobalt ground, short paint dashes, one haloed star.
  const SKY = (id, sx, sy) => `<defs><radialGradient id="${id}" cx="50%" cy="40%" r="75%"><stop offset="0" stop-color="#3E63C8"/><stop offset="1" stop-color="#1C2C5E"/></radialGradient></defs>
      <rect width="64" height="64" fill="url(#${id})"/>
      <g fill="none" stroke-linecap="round" stroke-width="1.8">
        <g stroke="#7FA3E6"><path d="M4 10q5-3 9 0"/><path d="M18 6q5-2 9 1"/><path d="M44 8q4-3 8 0"/><path d="M3 30q4-3 7 0"/><path d="M55 33q3-3 6 0"/><path d="M50 18q4 1 7 4"/></g>
        <g stroke="#9DBDEB"><path d="M30 4q5-1 8 2"/><path d="M8 20q3-3 7-2"/><path d="M56 44q3-2 6 1"/></g>
        <g stroke="#2E4FA8"><path d="M14 14q4-2 7 1"/><path d="M38 14q4-1 6 2"/><path d="M5 42q3-2 6 0"/></g>
        <g stroke="#F5C431"><path d="M${sx - 5} ${sy}a5 5 0 0 1 5-5"/><path d="M${sx + 5} ${sy}a5 5 0 0 1-5 5"/><path d="M${sx} ${sy - 5}a5 5 0 0 1 5 5" stroke="#F7DA6A"/></g>
      </g>
      <circle cx="${sx}" cy="${sy}" r="2" fill="#FFF1A8"/>`;
  window.SwapfumeTheme = {
    id: "van-gogh",
    name: "Vincent van Gogh",
    // Member 1: woman with long dark hair, in a sunflower-yellow smock with painted dashes
    avatarLeft: `<svg class="avatar" viewBox="0 0 64 64" aria-hidden="true">${SKY("vgL", 52, 12)}
      <path d="M15 34c0-14 7-21 17-21s17 7 17 21v19H15z" fill="#2A1C14" stroke="#14100B" stroke-width="1"/>
      <g fill="none" stroke="#5A3A24" stroke-width="1.2" stroke-linecap="round"><path d="M18 36q-1 8 0 15"/><path d="M46 36q1 8 0 15"/><path d="M21 22q-3 6-3 12"/><path d="M43 22q3 6 3 12"/></g>
      <path d="M8 64c0-12 10-19 24-19s24 7 24 19z" fill="#F2BC28" stroke="#7A5512" stroke-width="1.1"/>
      <g fill="none" stroke-linecap="round" stroke-width="1.6"><path d="M14 58q3-2 6-1" stroke="#E3A21E"/><path d="M24 53q3-2 6 0" stroke="#FADB6E"/><path d="M36 54q3-2 6 0" stroke="#E3A21E"/><path d="M45 59q3-2 6 0" stroke="#FADB6E"/><path d="M28 61q3-2 6 0" stroke="#C98C14"/></g>
      <rect x="28" y="37" width="8" height="9" rx="3.5" fill="#E8C3A8" stroke="#8A5A3C" stroke-width=".6"/>
      <ellipse cx="32" cy="29" rx="10.5" ry="12" fill="#F5DCC8" stroke="#8A5A3C" stroke-width=".9"/>
      <g fill="none" stroke="#E8B89A" stroke-width="1" stroke-linecap="round"><path d="M24 26q1-2 3-2"/><path d="M38 38q2-1 3-3"/></g>
      <path d="M21 28c1-9 6-13 12-13 7 0 11 5 11 11-6 0-12-2-16-7-1 4-4 7-7 9z" fill="#2A1C14" stroke="#14100B" stroke-width=".8"/>
      <g fill="none" stroke="#6B4630" stroke-width="1" stroke-linecap="round"><path d="M29 18q4 1 7 4"/><path d="M25 21q2-2 4-3"/></g>
      <path d="M26 30.5q1.8 1.4 3.6 0M34.4 30.5q1.8 1.4 3.6 0" fill="none" stroke="#3A2620" stroke-width="1.2" stroke-linecap="round"/>
      <circle cx="25" cy="34" r="2" fill="#F08F7A" opacity=".55"/><circle cx="39" cy="34" r="2" fill="#F08F7A" opacity=".55"/>
      <path d="M29.8 35.6q2.2 1.4 4.4 0" fill="none" stroke="#B5402A" stroke-width="1.2" stroke-linecap="round"/>
      <g stroke="#7A5512" stroke-width=".5"><circle cx="41.5" cy="17" r="3" fill="#F5C431"/></g>
      <g fill="none" stroke="#C98C14" stroke-width=".8" stroke-linecap="round"><path d="M39.5 15.5l4 3M43.5 15.5l-4 3M41.5 14v6"/></g>
      <circle cx="41.5" cy="17" r="1.1" fill="#6B4A1C"/>
    </svg>`,
    // Member 2: person with dark curly hair and round glasses, in a cobalt work jacket
    avatarRight: `<svg class="avatar" viewBox="0 0 64 64" aria-hidden="true">${SKY("vgR", 12, 12)}
      <path d="M8 64c0-12 10-19 24-19s24 7 24 19z" fill="#2E4FA8" stroke="#14204A" stroke-width="1.1"/>
      <g fill="none" stroke-linecap="round" stroke-width="1.6"><path d="M13 58q3-2 6-1" stroke="#5B82D9"/><path d="M22 52q3-2 6 0" stroke="#7FA3E6"/><path d="M38 52q3-2 6 0" stroke="#5B82D9"/><path d="M46 58q3-2 6 0" stroke="#7FA3E6"/></g>
      <path d="M26 45l6 7 6-7" fill="none" stroke="#F7EFD6" stroke-width="1.6" stroke-linejoin="round"/>
      <rect x="28" y="37" width="8" height="9" rx="3.5" fill="#94603F" stroke="#5A3622" stroke-width=".6"/>
      <ellipse cx="32" cy="29" rx="11" ry="12" fill="#AE7350" stroke="#5A3622" stroke-width=".9"/>
      <g fill="none" stroke="#C48A64" stroke-width="1" stroke-linecap="round"><path d="M23 33q1 2 3 3"/><path d="M41 33q-1 2-3 3"/></g>
      <g fill="#1E140D" stroke="#0E0A07" stroke-width=".6"><circle cx="23" cy="22" r="5"/><circle cx="28" cy="17.5" r="5.2"/><circle cx="34" cy="16.5" r="5.2"/><circle cx="39.5" cy="19.5" r="5"/><circle cx="42" cy="24.5" r="3.6"/><circle cx="21.5" cy="26" r="3"/></g>
      <g fill="none" stroke="#5B82D9" stroke-width=".9" stroke-linecap="round" opacity=".9"><path d="M25 18a1.6 1.6 0 1 1 1.6 1.6"/><path d="M34 15a1.6 1.6 0 1 1 1.6 1.6"/><path d="M40 21a1.4 1.4 0 1 1 1.4 1.4"/><path d="M21 24a1.3 1.3 0 1 1 1.3 1.3"/></g>
      <g fill="none" stroke="#F2BC28" stroke-width="1.4"><circle cx="27.3" cy="30" r="3.6"/><circle cx="36.7" cy="30" r="3.6"/><path d="M30.9 29.6h2.2"/></g>
      <circle cx="27.3" cy="30.2" r="1.3" fill="#1E140D"/><circle cx="36.7" cy="30.2" r="1.3" fill="#1E140D"/>
      <path d="M28.3 35.3q3.7 3.2 7.4 0" fill="none" stroke="#4A2418" stroke-width="1.5" stroke-linecap="round"/>
    </svg>`,
    // Left bottle: a rose, painted in short thick strokes
    bottleLeft: `<svg viewBox="0 0 36 60" aria-hidden="true">
      <rect x="13" y="3" width="10" height="8" rx="2" fill="#F2BC28" stroke="#9A6A12" stroke-width=".8"/><rect x="14.5" y="10" width="7" height="6" fill="#F7EFD6"/>
      <rect x="4" y="15" width="28" height="42" rx="11" fill="#DCE6F7" fill-opacity=".9" stroke="#5B82D9" stroke-width="1.4"/>
      <g fill="none" stroke-linecap="round" stroke-width="1.3" opacity=".55"><path d="M8 50q4-2 8 0" stroke="#7FA3E6"/><path d="M21 52q3-2 6 0" stroke="#9DBDEB"/></g>
      <path d="M18 54V34" stroke="#3F6E44" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M18 46c-5-1-8-4-8-7 4 0 7 2 8 7z" fill="#4F8A4E" stroke="#2E5A3C" stroke-width=".6"/><path d="M18 42c4-1 7-3 7-6-4 0-6 2-7 6z" fill="#4F8A4E" stroke="#2E5A3C" stroke-width=".6"/>
      <circle cx="18" cy="28" r="7" fill="#D8435A" stroke="#8E1F33" stroke-width=".8"/>
      <g fill="none" stroke-linecap="round"><path d="M13 27c1-4 4-6 7-5 2 1 3 3 2 5" stroke="#F28A96" stroke-width="1.7"/>
      <path d="M15.5 29c0-2.5 2-3.5 3.5-3 1.5.5 1.5 2.4 0 3" stroke="#8E1F33" stroke-width="1.4"/>
      <path d="M11.5 30c1 3.5 4 5 6.5 5s5-1.5 6.5-4.5" stroke="#B02E46" stroke-width="1.4"/></g>
      <rect x="7" y="19" width="3" height="22" rx="1.5" fill="#fff" fill-opacity=".7"/>
    </svg>`,
    // Right bottle: a vanilla pod with its pale flower
    bottleRight: `<svg viewBox="0 0 36 60" aria-hidden="true">
      <rect x="12.5" y="2" width="11" height="9" rx="2.5" fill="#2E4FA8" stroke="#14204A" stroke-width=".8"/>
      <rect x="10" y="10" width="16" height="48" rx="6" fill="#FFF3D6" fill-opacity=".92" stroke="#E3A21E" stroke-width="1.4"/>
      <rect x="10.7" y="36" width="14.6" height="21.3" rx="5.3" fill="#F7DA6A" fill-opacity=".65"/>
      <g fill="none" stroke-linecap="round" stroke-width="1.2" opacity=".7"><path d="M12 44q3-1.5 5 0" stroke="#E3A21E"/><path d="M19 50q3-1.5 5 0" stroke="#F2BC28"/></g>
      <path d="M16 15c-2 10-1.5 26 1 39 .6 2 2.4 2 2.6 0 1.2-13 .6-29-1.6-39-.5-1.6-1.6-1.6-2 0z" fill="#4A2C1C" stroke="#2A170D" stroke-width=".5"/>
      <path d="M17.2 18c-.8 10-.4 22 .9 33" stroke="#8A5A36" stroke-width=".9" fill="none" stroke-linecap="round"/>
      <path d="M18 15c1.5-2.5 4-3.5 6-2.5-1.5 2.4-3.6 3.2-6 2.5z" fill="#F7EEC8" stroke="#C98C14" stroke-width=".6"/>
      <rect x="12.5" y="14" width="2.4" height="38" rx="1.2" fill="#fff" fill-opacity=".7"/>
    </svg>`,
  };
})();
