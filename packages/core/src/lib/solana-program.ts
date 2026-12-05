/**
 * The address to name where a program takes the payer of the accounts it opens
 * (an Anchor `fee_payer`), when the app does not know who pays: Pollar puts the
 * app's sponsor there when it pays the rent of the program's accounts, and the
 * user's wallet otherwise. `new PublicKey(SOLANA_FEE_PAYER)` in Anchor's
 * `.accounts({...})`. Nobody holds a key for it.
 */
export const SOLANA_FEE_PAYER = '5xq2n9fbt9BGCowjW2wbA46kqewqnMgDCHVcpp5Xznyk';
