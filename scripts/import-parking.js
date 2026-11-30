import fs from 'fs';
import path from 'path';
import mongoose from '../server/node_modules/mongoose/index.js';
import dotenv from '../server/node_modules/dotenv/lib/main.js';
dotenv.config({ path: './server/.env' });

import { User } from '../server/src/models/User.model.js';
import { ImportService } from '../server/src/services/import.service.js';

const parseCsv = (csvText) => {
  const lines = csvText.trim().split('\n');
  if (lines.length < 2) return [];

  const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
  const records = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    
    // Split preserving quotes
    const values = [];
    let current = '';
    let inQuotes = false;
    for (let char of line) {
      if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === ',' && !inQuotes) {
        values.push(current.trim().replace(/^"|"$/g, ''));
        current = '';
      } else {
        current += char;
      }
    }
    values.push(current.trim().replace(/^"|"$/g, ''));

    const record = {};
    headers.forEach((h, index) => {
      record[h] = values[index] !== undefined ? values[index] : '';
    });
    records.push(record);
  }
  return records;
};

const runCliImport = async () => {
  const filePath = process.argv[2] || 'sample-data/hyderabad-parking-sample.csv';
  const fullPath = path.resolve(filePath);

  if (!fs.existsSync(fullPath)) {
    console.error(`[Error] CSV file not found: ${fullPath}`);
    process.exit(1);
  }

  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/smartpark_dev';

  try {
    await mongoose.connect(uri);
    console.log('[CLI Import] Connected to MongoDB');

    let admin = await User.findOne({ role: 'ADMIN' });
    if (!admin) {
      console.error('[Error] No admin user found in database. Run `node scripts/create-admin.js` first.');
      process.exit(1);
    }

    const csvContent = fs.readFileSync(fullPath, 'utf8');
    const records = parseCsv(csvContent);

    console.log(`[CLI Import] Parsed ${records.length} records from ${path.basename(fullPath)}`);

    const job = await ImportService.processImportRecords({
      records,
      fileName: path.basename(fullPath),
      format: 'CSV',
      sourceName: 'CLI Batch Import',
      executedBy: admin._id
    });

    console.log('\n[CLI Import Completed]');
    console.log(`- Total Records: ${job.totalRecords}`);
    console.log(`- Successfully Imported: ${job.importedCount}`);
    console.log(`- Potential Duplicates Skipped: ${job.duplicateCount}`);
    console.log(`- Invalid Records: ${job.invalidCount}`);

    if (job.importErrors && job.importErrors.length > 0) {
      console.log('\nAudit Discrepancies:');
      job.importErrors.forEach((err) => {
        console.log(`  Row ${err.row} [${err.recordName}]: ${err.reason}`);
      });
    }

    await mongoose.connection.close();
    console.log('[CLI Import] Finished.');
  } catch (error) {
    console.error('[CLI Import Error]:', error.message);
    process.exit(1);
  }
};

runCliImport();
