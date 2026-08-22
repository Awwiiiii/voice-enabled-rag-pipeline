import { motion } from 'motion/react'

export default function SectionHeading({
  eyebrow,
  title,
  subtitle,
}: {
  eyebrow: string
  title: string
  subtitle?: string
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-80px' }}
      transition={{ duration: 0.5 }}
      className="mb-10 max-w-2xl"
    >
      <p className="font-mono text-xs uppercase tracking-[0.3em] text-uv-lime">{eyebrow}</p>
      <h2 className="mt-3 font-display text-3xl font-semibold text-sand md:text-4xl">{title}</h2>
      {subtitle && <p className="mt-3 font-body text-sand/70">{subtitle}</p>}
    </motion.div>
  )
}
