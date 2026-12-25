// SWAPFUME THEME ART: Alphonse Mucha (Art Nouveau). Theme id: mucha
// Replaced every week by the style agent (themes/WEEKLY-STYLE-AGENT.md), together with css/theme.css.
// Four small inline SVGs for the welcome page: two members (drawn, never real people) and the two
// bottles they swap. Rules: viewBox 0 0 64 64 for avatars (with class="avatar"), 0 0 36 60 for bottles,
// aria-hidden="true", unique gradient ids, no external images, no scripts.
(function () {
  // Behind each portrait: pale sage paper and a gold halo with a dotted mosaic ring, as in his posters.
  const HALO = (id, tint) => `<defs><radialGradient id="${id}" cx="50%" cy="42%" r="60%"><stop offset="0" stop-color="#F6EBC9"/><stop offset="1" stop-color="${tint}"/></radialGradient></defs>
      <rect width="64" height="64" fill="#EEEFE3"/>
      <circle cx="32" cy="27" r="22" fill="url(#${id})" stroke="#6E5C46" stroke-width=".9"/>
      <circle cx="32" cy="27" r="19" fill="none" stroke="#C9A55A" stroke-width="2.4" stroke-dasharray=".4 3.2" stroke-linecap="round"/>
      <circle cx="32" cy="27" r="16.5" fill="none" stroke="#6E5C46" stroke-width=".6"/>`;
  window.SwapfumeTheme = {
    id: "mucha",
    name: "Alphonse Mucha",
    // Member 1: woman with long flowing auburn hair in whiplash curls, a wreath of small blush flowers, sage gown
    avatarLeft: `<svg class="avatar" viewBox="0 0 64 64" aria-hidden="true">${HALO("muL", "#E3CC8E")}
      <path d="M17 30c-2-11 5-19 15-19s17 8 15 19c2 8 6 12 10 14-3 4-8 4-11 1 1 6-2 12-6 14H23c-4-2-7-8-6-14-3 3-8 3-11-1 4-2 9-6 11-14z" fill="#9A4E2E" stroke="#4A2E1E" stroke-width=".9"/>
      <g fill="none" stroke="#C8784E" stroke-width=".9" stroke-linecap="round"><path d="M19 32q-3 7-9 11"/><path d="M45 32q3 7 9 11"/><path d="M21 38q-1 8 3 14"/><path d="M43 38q1 8-3 14"/><path d="M24 16q-5 4-6 11"/></g>
      <path d="M10 64c1-11 10-17 22-17s21 6 22 17z" fill="#9FB08A" stroke="#4A3A2A" stroke-width="1"/>
      <path d="M22 50q10 7 20 0" fill="none" stroke="#C9A55A" stroke-width="1.6"/>
      <g fill="#C9A55A"><circle cx="26" cy="53.5" r=".9"/><circle cx="32" cy="55" r=".9"/><circle cx="38" cy="53.5" r=".9"/></g>
      <rect x="28" y="37" width="8" height="10" rx="3.5" fill="#F0DCC8" stroke="#6E5C46" stroke-width=".6"/>
      <ellipse cx="32" cy="29" rx="10" ry="11.5" fill="#F8E8D8" stroke="#6E5C46" stroke-width=".9"/>
      <path d="M22 28c0-8 4-13 10-13s10 4 10 11c-4-1-7-4-9-8-2 5-6 8-11 10z" fill="#9A4E2E" stroke="#4A2E1E" stroke-width=".8"/>
      <g fill="#F4E6EC" stroke="#6E5C46" stroke-width=".5"><circle cx="23" cy="20" r="2.3"/><circle cx="27.5" cy="15.8" r="2.3"/><circle cx="33" cy="14.6" r="2.3"/><circle cx="38.5" cy="16.2" r="2.3"/><circle cx="42" cy="20.5" r="2.3"/></g>
      <g fill="#C9A0B5"><circle cx="23" cy="20" r=".9"/><circle cx="27.5" cy="15.8" r=".9"/><circle cx="33" cy="14.6" r=".9"/><circle cx="38.5" cy="16.2" r=".9"/><circle cx="42" cy="20.5" r=".9"/></g>
      <path d="M26.4 30.4q1.6 1 3.2 0M34.4 30.4q1.6 1 3.2 0" fill="none" stroke="#4A3A2A" stroke-width="1.1" stroke-linecap="round"/>
      <circle cx="25.6" cy="34" r="1.7" fill="#E8A0A0" opacity=".45"/><circle cx="38.4" cy="34" r="1.7" fill="#E8A0A0" opacity=".45"/>
      <path d="M30.4 35.8q1.6 1 3.2 0" fill="none" stroke="#9A3E50" stroke-width="1.3" stroke-linecap="round"/>
    </svg>`,
    // Member 2: person with dark curly hair and round gold-rimmed glasses, in a plum coat with a lily brooch
    avatarRight: `<svg class="avatar" viewBox="0 0 64 64" aria-hidden="true">${HALO("muR", "#D9C7DA")}
      <path d="M10 64c1-11 10-17 22-17s21 6 22 17z" fill="#6B3A5B" stroke="#3A2030" stroke-width="1"/>
      <path d="M25 47l7 9 7-9" fill="#FAFAF4" stroke="#4A3A2A" stroke-width=".9" stroke-linejoin="round"/>
      <g fill="none" stroke="#C9A55A" stroke-width="1" stroke-linecap="round"><path d="M16 60q4-5 9-5"/><path d="M48 60q-4-5-9-5"/></g>
      <path d="M43 55c-1.5-1.5-1.5-3.5 0-4.6 1.5 1.1 1.5 3.1 0 4.6zM43 55c1.6-1 3.6-.6 4.4 1-1.6.9-3.4.5-4.4-1zM43 55c-1.6-1-3.6-.6-4.4 1 1.6.9 3.4.5 4.4-1z" fill="#F4E6EC" stroke="#6E5C46" stroke-width=".4"/>
      <rect x="28" y="37" width="8" height="10" rx="3.5" fill="#A87452" stroke="#4A2E1E" stroke-width=".6"/>
      <ellipse cx="32" cy="29" rx="10.5" ry="11.5" fill="#BC8660" stroke="#4A2E1E" stroke-width=".9"/>
      <g fill="#2E2218" stroke="#1E160F" stroke-width=".6"><circle cx="23" cy="22" r="4.8"/><circle cx="27.6" cy="17.6" r="5"/><circle cx="33.4" cy="16.4" r="5"/><circle cx="39" cy="19" r="4.8"/><circle cx="42" cy="24" r="3.5"/><circle cx="21.6" cy="26.2" r="2.9"/></g>
      <g fill="none" stroke="#6E5A48" stroke-width=".8" stroke-linecap="round"><path d="M25 18a1.6 1.6 0 1 1 1.6 1.6"/><path d="M33 15a1.6 1.6 0 1 1 1.6 1.6"/><path d="M39.6 20.6a1.4 1.4 0 1 1 1.4 1.4"/><path d="M21 24a1.3 1.3 0 1 1 1.3 1.3"/></g>
      <g fill="none" stroke="#8A6420" stroke-width="1.3"><circle cx="27.4" cy="30" r="3.6"/><circle cx="36.6" cy="30" r="3.6"/><path d="M31 29.6h2"/></g>
      <path d="M26 30.4q1.3.9 2.6 0M35.3 30.4q1.3.9 2.6 0" fill="none" stroke="#2E2218" stroke-width="1.1" stroke-linecap="round"/>
      <path d="M28.6 35.3q3.4 2.8 6.8 0" fill="none" stroke="#5A2418" stroke-width="1.4" stroke-linecap="round"/>
    </svg>`,
    // Left bottle: a rose under a gold horseshoe arch label, sage cap with an ornament band
    bottleLeft: `<svg viewBox="0 0 36 60" aria-hidden="true">
      <rect x="13" y="3" width="10" height="8" rx="4" fill="#9FB08A" stroke="#4A3A2A" stroke-width=".8"/><rect x="14.5" y="10" width="7" height="6" fill="#E9D7A4" stroke="#4A3A2A" stroke-width=".5"/>
      <rect x="4" y="15" width="28" height="42" rx="12" fill="#FAFAF4" stroke="#6E5C46" stroke-width="1.4"/>
      <path d="M8 52V30a10 10 0 0 1 20 0v22" fill="#F4E6EC" stroke="#C9A55A" stroke-width="1.3"/>
      <path d="M18 50V34" stroke="#3D5C44" stroke-width="1.6" stroke-linecap="round"/>
      <path d="M18 46c-4-1-7-3.5-7-6.5 3.5 0 6 2 7 6.5z" fill="#9FB08A" stroke="#4A3A2A" stroke-width=".5"/><path d="M18 42c3.5-1 6-3 6-5.5-3.5 0-5.4 2-6 5.5z" fill="#9FB08A" stroke="#4A3A2A" stroke-width=".5"/>
      <circle cx="18" cy="29" r="6.4" fill="#C96A82" stroke="#6E3A48" stroke-width=".8"/>
      <g fill="none" stroke="#6E3A48" stroke-width=".7" stroke-linecap="round"><path d="M14.4 28c1-2.7 3.6-4 6-3.2"/><path d="M15.8 29.8c0-2.2 1.8-3.2 3.2-2.7 1.4.5 1.4 2.2 0 2.7"/><path d="M12.5 31c1.4 2.7 3.6 3.6 5.5 3.6s4-1 5-3.2"/></g>
      <path d="M8 53h20" stroke="#C9A55A" stroke-width="1.3"/>
      <rect x="6.5" y="19" width="2.2" height="18" rx="1.1" fill="#fff" fill-opacity=".8"/>
    </svg>`,
    // Right bottle: a tall vanilla pod with its pale orchid flower, plum cap and a gold whiplash ribbon
    bottleRight: `<svg viewBox="0 0 36 60" aria-hidden="true">
      <rect x="12.5" y="2" width="11" height="9" rx="4.5" fill="#6B3A5B" stroke="#3A2030" stroke-width=".8"/>
      <rect x="10" y="10" width="16" height="48" rx="7" fill="#FAFAF4" stroke="#6E5C46" stroke-width="1.4"/>
      <rect x="10.7" y="42" width="14.6" height="15.3" rx="6" fill="#E9D7A4"/>
      <path d="M11 46c3-3 5 2 8-1s4-2 6 0" fill="none" stroke="#8A6420" stroke-width=".9" stroke-linecap="round"/>
      <path d="M16 15c-2 10-1.5 26 1 39 .6 2 2.4 2 2.6 0 1.2-13 .6-29-1.6-39-.5-1.6-1.6-1.6-2 0z" fill="#4A3020" stroke="#2A1A10" stroke-width=".6"/>
      <path d="M17.2 18c-.8 10-.4 22 .9 33" stroke="#8A5A36" stroke-width=".9" fill="none" stroke-linecap="round"/>
      <path d="M18 15c1.4-2.6 4-3.6 6.2-2.6-1.4 2.5-3.8 3.3-6.2 2.6zM18 15c-.4-2.4.8-4.4 2.6-5 .5 2.2-.6 4.2-2.6 5z" fill="#FBF3D6" stroke="#6E5C46" stroke-width=".5"/>
      <path d="M12 22c4 2 2 6 6 8s2 6 6 7" fill="none" stroke="#C9A55A" stroke-width="1" stroke-linecap="round"/>
      <rect x="12.2" y="14" width="2" height="22" rx="1" fill="#fff" fill-opacity=".85"/>
    </svg>`,
  };
})();
