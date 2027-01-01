export const OWN = "own";
export const isOwnCard = (id: string | null | undefined) => id === OWN || !!id?.startsWith(`${OWN}:`);
