/** Whether a file is a model, by its name. Apart from the reader, for the editor to ask. */
export const isModelFile = (name: string): boolean => /\.rbxmx?$/i.test(name);

/**
 * The file a version of a place is of: `place.rbxl` of
 * `place.rbxl:1a2b-…`, a stamp being a file and its bytes' fingerprint. Every
 * change names the version it is made on, so this is how one is known to be
 * of a model file, and of which.
 */
export const stampFile = (stamp: string): string => stamp.slice(0, stamp.lastIndexOf(":"));
