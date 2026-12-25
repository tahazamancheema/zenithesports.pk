import { Exo_2, Rajdhani } from 'next/font/google'

/**
 * Zenith Legion Series type, matched to the tournament poster:
 * Exo 2 heavy italic for headlines (the poster's "80,000"), Rajdhani for
 * labels and numbers (its squared "PRIZEPOOL" lettering).
 */
export const zlsDisplay = Exo_2({
  subsets: ['latin'],
  weight: ['600', '700', '800', '900'],
  style: ['normal', 'italic'],
  variable: '--zls-display',
  display: 'swap',
})

export const zlsLabel = Rajdhani({ subsets: ['latin'], weight: ['500', '600', '700'], variable: '--zls-label', display: 'swap' })

export const zlsFontVariables = `${zlsDisplay.variable} ${zlsLabel.variable}`
