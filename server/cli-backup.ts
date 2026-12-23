import 'dotenv/config'
import fs from 'node:fs'
import path from 'node:path'
import { BACKUP_DIR, createScopedPrisma, disconnectPrisma, getPrisma } from './db'

async function main() {
  const prisma = await getPrisma()
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const fileName = `smart-pos-manual-${stamp}.db`
  const outPath = path.join(BACKUP_DIR, fileName)
  const escaped = outPath.replace(/\\/g, '/').replace(/'/g, "''")

  await prisma.$executeRawUnsafe(`VACUUM INTO '${escaped}';`)

  const verifier = await createScopedPrisma(outPath)
  try {
    const check = (await verifier.$queryRawUnsafe('PRAGMA integrity_check;')) as { integrity_check: string }[]
    if (!check[0] || check[0].integrity_check.toLowerCase() !== 'ok') {
      fs.unlinkSync(outPath)
      throw new Error('Backup integrity check failed')
    }
    const stat = fs.statSync(outPath)
    await prisma.backupHistory.create({
      data: {
        fileName,
        backupType: 'manual_db',
        sizeBytes: stat.size,
        status: 'verified',
        note: 'Created via CLI backup command',
        createdByName: 'CLI Backup',
      },
    })
    console.log(`Verified SMART POS SQLite backup created at: ${outPath}`)
  } finally {
    await verifier.$disconnect()
    await disconnectPrisma()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
