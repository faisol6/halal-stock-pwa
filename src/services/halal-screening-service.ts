import type { HalalScreenInput } from "../types/halal.ts";
import {
  screenHalalStatus,
  type HalalAssessment,
} from "../lib/halal.ts";

export interface HalalScreeningService {
  screen(input: HalalScreenInput): HalalAssessment;
}

export const defaultHalalScreeningService: HalalScreeningService = {
  screen: screenHalalStatus,
};
