const DOOR_PLAYED_KEY = "mbti:door-played:v1";

/**
 * True for the first show of this browser session, which it also uses up. When the browser will not
 * keep that (storage missing or blocked) the show plays again: it can always be skipped.
 */
export function takeDoorPlay(storage: Pick<Storage, "getItem" | "setItem"> | null): boolean {
  try {
    if (storage?.getItem(DOOR_PLAYED_KEY)) return false;
    storage?.setItem(DOOR_PLAYED_KEY, "1");
  } catch {
    // Not remembered.
  }
  return true;
}
