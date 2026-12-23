'use strict';
// Request building and error texts of the compiled node, without n8n. Real n8n versions are covered by
// local/verify-n8n-real.mjs in the main repository.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { UsePdfMaker } = require('../dist/nodes/UsePdfMaker/UsePdfMaker.node.js');

const PDF = Buffer.from('%PDF-1.7 test');
function context(params, { binary, respond, continueOnFail = false } = {}) {
	const requests = [];
	return { requests, self: {
		getInputData: () => [{ json: {} }], getNode: () => ({ name: 'n', type: 't', typeVersion: 1, parameters: {} }),
		continueOnFail: () => continueOnFail,
		getNodeParameter: (n) => ({ options: {}, binaryPropertyName: 'data', ...params })[n],
		helpers: {
			assertBinaryData: () => binary.meta, getBinaryDataBuffer: async () => binary.content,
			prepareBinaryData: async (b, fileName, mimeType) => ({ b, fileName, mimeType, fileExtension: 'pdf' }),
			httpRequestWithAuthentication: async (cred, o) => { requests.push({ cred, ...o }); return respond ? respond(o, requests.length) : { body: PDF }; },
		},
	} };
}
const run = async (c) => (await new UsePdfMaker().execute.call(c.self))[0];
const parse = async (r) => new Response(r.body, { headers: r.headers }).formData();

describe('UsePDFMaker node', () => {
	for (const kb of [10, 75, 100, 1024, 5 * 1024]) {
		it(`${kb} KB document is sent as multipart, byte for byte`, async () => {
			const content = require('node:crypto').randomBytes(kb * 1024);
			const c = context({ operation: 'documentToPdf' }, { binary: { meta: { fileName: 'Fatura "ş".docx', mimeType: 'application/x' }, content } });
			const [item] = await run(c);
			const f = (await parse(c.requests[0])).get('files');
			assert.equal(f.name, 'Fatura "ş".docx'); assert.ok(Buffer.from(await f.arrayBuffer()).equals(content));
			assert.deepEqual(item.json, { success: true, operation: 'documentToPdf' }); assert.equal(item.binary.data.fileName, 'output.pdf'); assert.deepEqual(item.pairedItem, { item: 0 });
		});
	}
	it('HTML is sent as index.html, a URL as JSON, with the same credential as before', async () => {
		const a = context({ operation: 'htmlToPdf', html: '<h1>ş</h1>' }); await run(a);
		const f = (await parse(a.requests[0])).get('files'); assert.equal(f.name, 'index.html'); assert.equal(await f.text(), '<h1>ş</h1>');
		const b = context({ operation: 'urlToPdf', url: 'https://e.test' }); await run(b);
		assert.deepEqual(b.requests[0].body, { url: 'https://e.test' }); assert.equal(b.requests[0].cred, 'usePdfMakerApi');
	});
	it('follows pdf_url when the API answers with JSON', async () => {
		const c = context({ operation: 'urlToPdf', url: 'x' }, { respond: (o, n) => ({ body: n === 1 ? Buffer.from('{"pdf_url":"/v1/conversions/1/download"}') : PDF }) });
		const [item] = await run(c); assert.equal(c.requests[1].url, 'https://api.usepdfmaker.com/v1/conversions/1/download'); assert.ok(item.binary.data.b.equals(PDF));
	});
	it('a file name cannot add headers', async () => {
		const c = context({ operation: 'documentToPdf' }, { binary: { meta: { fileName: 'a\r\nX-Evil: 1.docx' }, content: Buffer.from('x') } }); await run(c);
		assert.doesNotMatch(c.requests[0].body.toString(), /\r\nX-Evil/);
	});
	it("shows the API's own error text", async () => {
		const fail = () => { throw Object.assign(new Error('Request failed with status code 402'), { httpCode: '402', response: { status: 402, data: Buffer.from('{"error":"quota_exceeded","message":"Your Free plan credits are exhausted."}') } }); };
		const c = context({ operation: 'urlToPdf', url: 'x' }, { respond: fail, continueOnFail: true });
		assert.equal((await run(c))[0].json.error, 'Your Free plan credits are exhausted.');
		await assert.rejects(run(context({ operation: 'urlToPdf', url: 'x' }, { respond: fail })), (e) => /credits are exhausted/.test(`${e.message} ${e.description}`) && e.httpCode === '402');
	});
});
