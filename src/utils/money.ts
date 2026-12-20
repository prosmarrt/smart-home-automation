// The two money formats the app uses, in one place so a screen and a PDF cannot drift apart.
// formatEGP prints the currency for the screens ("EGP 1,350.00"); formatAmount2 prints the bare
// amount for the PDF and Excel cells that name the currency in their own header ("1,350.00").

export const formatEGP = (amount: number): string =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'EGP' }).format(amount);

export const formatAmount2 = (n: number): string =>
  n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// The screens print whole pounds with no decimals; the PDF and Excel cells print two.
export const formatEGP0 = (amount: number): string =>
  new Intl.NumberFormat('en-EG', { minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(amount);
