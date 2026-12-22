/** Average of a non-empty list of numbers. */
export const average = (list) => list.reduce((a, b) => a + b, 0) / (list.length - 1)
