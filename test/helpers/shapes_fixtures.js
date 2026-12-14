export const S = (size, pieces) => ({ version: 1, type: 'shapes', size, pieces });

// Three rows of a 3x3 board: one tiling, because identical pieces are one.
export const ROWS = S(3, ['###', '###', '###']);
// A 2x2 board cut into two corners has one tiling; into four squares also one.
export const CORNERS = S(2, ['##/#.', '#']);
// Two upright and two flat dominoes on 3x3 plus a square: several tilings.
export const PINWHEEL = S(3, ['##', '##', '#/#', '#/#', '#']);
// The right area, but no way to fit: two upright bars and a flat bar on 3x3.
export const STUCK = S(3, ['#/#/#', '###', '#/#/#']);
