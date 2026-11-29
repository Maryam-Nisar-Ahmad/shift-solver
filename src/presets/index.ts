import { callcenter } from "./callcenter";
import { cafe } from "./cafe";
import type { Preset } from "./helpers";
import { ward } from "./ward";
import { wardShort } from "./wardShort";

export type { Preset };
export const PRESETS: Preset[] = [cafe, ward, wardShort, callcenter];
