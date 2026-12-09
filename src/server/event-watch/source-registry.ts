import type {IssuerSource} from "./contracts.ts";
// Verified via each issuer's official investor website; sources do not seed rankings.
export const issuerSources:readonly IssuerSource[]=[
 {ticker:"NVDA",cik:"0001045810",url:"https://investor.nvidia.com/home/default.aspx",verifiedAt:"2026-09-30",verificationUrl:"https://investor.nvidia.com/home/default.aspx",format:"HTML"},
 {ticker:"BB",cik:"0001070235",url:"https://investors.blackberry.com/",verifiedAt:"2026-09-30",verificationUrl:"https://www.blackberry.com/us/en/company/investors",format:"HTML"},
];
