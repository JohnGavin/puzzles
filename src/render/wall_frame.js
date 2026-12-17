// The mark on a Lamps wall whose number is broken. Pure data, so a test can
// check it against the theme colours. Sizes are in cells, from the wall centre.
// `tone` is a theme key.
//
// The "bad" frame is close in brightness to the wall (1.07:1 in the dark
// theme), so a thin outline in the wall-number colour runs along its inner
// side: that one differs from both by brightness, in either theme.

export const BAD_WALL_FRAMES = Object.freeze([
  Object.freeze({ half: 0.42, thickness: 0.08, tone: 'bad' }),
  Object.freeze({ half: 0.355, thickness: 0.05, tone: 'wallText' }),
]);

// Under the number; `y` is the distance below the centre.
export const BAD_WALL_UNDERLINE = Object.freeze({ half: 0.18, y: 0.27, thickness: 0.06, tone: 'wallText' });
