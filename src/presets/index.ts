import { callcenter } from "./callcenter";
import { cafe } from "./cafe";
import type { Preset } from "./helpers";
import { ward } from "./ward";

export type { Preset };
export const PRESETS: Preset[] = [cafe, ward, callcenter];
