/** Whether a file is a model, by its name. Apart from the reader, for the editor to ask. */
export const isModelFile = (name: string): boolean => /\.rbxmx?$/i.test(name);
