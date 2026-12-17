// The version the faults column is written with, as `{ version, faults }`. A bare array of faults
// in the column has no version, and reads through the decoder for that shape.
export const faultsVersion = 2;
