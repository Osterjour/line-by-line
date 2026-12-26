var assert = require('assert');
var PassThrough = require('stream').PassThrough;
var LineByLineReader = require('./line-by-line');
var completed = 0;

function checkLines(chunks, expected, skipEmptyLines) {
	var input = new PassThrough({ objectMode: true });
	var reader = new LineByLineReader(input, { skipEmptyLines: skipEmptyLines });
	var lines = [];

	reader.on('line', function (line) {
		lines.push(line);
	});
	reader.on('end', function () {
		assert.deepStrictEqual(lines, expected);
		completed++;
	});

	chunks.forEach(function (chunk) {
		input.write(chunk);
	});
	input.end();
}

checkLines(['first\r', '\nsecond'], ['first', 'second']);
checkLines(['first\r', '', '\nsecond'], ['first', 'second']);
checkLines(['first\r', '\n\r', '\nlast\r'], ['first', '', 'last']);
checkLines(['first\r', '\n\nlast'], ['first', '', 'last']);
checkLines(['first\r', 'second\n', '\nlast'], ['first', 'second', '', 'last']);
checkLines(['first\r', '\n\r', '\nlast'], ['first', 'last'], true);

process.on('exit', function () {
	assert.strictEqual(completed, 6);
});
