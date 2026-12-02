export type DisplaySize = "kecil" | "sedang" | "besar";

export const DISPLAY_SIZES: readonly DisplaySize[] = ["kecil", "sedang", "besar"];
export const DISPLAY_SIZE_LABEL: Record<DisplaySize, string> = { kecil: "Kecil", sedang: "Sedang", besar: "Besar" };
export const DEFAULT_DISPLAY_SIZE: DisplaySize = "sedang";
export const DISPLAY_SIZE_KEY = "bt85.display-size";

/** Runs in the document head before the first paint, so no page flashes at the wrong size. */
export const DISPLAY_SIZE_SCRIPT = `try{var s=localStorage.getItem(${JSON.stringify(DISPLAY_SIZE_KEY)});document.documentElement.dataset.size=s==="kecil"||s==="besar"?s:"sedang"}catch(e){document.documentElement.dataset.size="sedang"}`;
