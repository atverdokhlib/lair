declare global { interface Window { LAIR: { base: string; mail: string; chat: string; phone: string; email: string } } }

export const fmt = (n: number) => new Intl.NumberFormat('uk-UA').format(n) + ' грн';
