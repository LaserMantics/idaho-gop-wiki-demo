// Validates the data folder against the back-end JSON Schemas (contract/schemas).
import fs from 'node:fs';
import path from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
const DATA = path.resolve(process.env.WIKI_DATA_DIR || (process.env.WIKI_DATA === 'sample' ? '../contract/sample' : '../backend/data/site'));
const SCH = path.resolve('../contract/schemas');
const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
for (const f of fs.readdirSync(SCH)) ajv.addSchema(JSON.parse(fs.readFileSync(path.join(SCH, f), 'utf8')));
const v = (id) => ajv.getSchema(id);
let n = 0, errs = 0;
const check = (schemaId, file) => {
  const ok = v(schemaId)(JSON.parse(fs.readFileSync(file, 'utf8'))); n++;
  if (!ok) { errs++; if (errs <= 10) console.error(file, JSON.stringify(v(schemaId).errors.slice(0, 3))); }
};
check('manifest.schema.json', path.join(DATA, 'manifest.json'));
check('index.schema.json', path.join(DATA, 'index.json'));
for (const [dir, id] of [['person', 'person.schema.json'], ['unit', 'unit.schema.json'], ['dispute', 'dispute.schema.json']])
  for (const f of fs.readdirSync(path.join(DATA, dir))) check(id, path.join(DATA, dir, f));
console.log(`[schema] ${n} files checked in ${DATA}, ${errs} invalid`);
process.exit(errs ? 1 : 0);
