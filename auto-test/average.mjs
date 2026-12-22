/** Average of a list of numbers; 0 when it is empty. */
export const average = (list) =>
  list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0
