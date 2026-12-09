import { MOCK_HALAL_INPUTS } from "../../data/mock-halal.ts";
import type { FilingsService } from "../contracts.ts";
import { DataNotFoundError } from "../contracts.ts";

export const mockFilingsService: FilingsService = {
  async getHalalInput(ticker) {
    const normalized = ticker.trim().toUpperCase();
    const input = MOCK_HALAL_INPUTS[normalized];

    if (!input) {
      throw new DataNotFoundError("Halal screening input", normalized);
    }

    return {
      ...input,
      businessActivity: { ...input.businessActivity },
      debt: { ...input.debt },
      interestBearingSecurities: { ...input.interestBearingSecurities },
      impermissibleIncome: { ...input.impermissibleIncome },
      receivablesToAssets: { ...input.receivablesToAssets },
    };
  },
};
