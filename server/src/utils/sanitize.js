// Input cleaning for anything a client sends.
export const clampNum = (v, lim) => (Number.isFinite(v) ? Math.max(-lim, Math.min(lim, v)) : 0);

export const cleanName = (v) => String(v || '').replace(/[^\w \-]/g, '').trim().slice(0, 14) || 'Player';

export const cleanChat = (v, maxLen) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
