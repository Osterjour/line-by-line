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

function checkClose(input, expected, close) {
	var reader = new LineByLineReader(input);
	var events = [];
	var fileClosed = false;
	var timeout = setTimeout(function () {
		assert.fail('Timed out waiting for end after close');
	}, 3000);

	reader.on('line', function (line) {
		assert.strictEqual(events.length, 0);
		if (typeof input === 'string') {
			reader._readStream.once('close', function () {
				fileClosed = true;
			});
		}
		events.push(line);
		close(reader);
		events.push('returned');
	});
	reader.on('end', function () {
		clearTimeout(timeout);
		if (typeof input === 'string') {
			assert.ok(fileClosed);
		}
		assert.deepStrictEqual(events, [expected, 'returned']);
		events.push('end');
		completed++;
		reader.close();
		reader.resume();
	});

	if (input instanceof PassThrough) {
		input.end('first\n\nignored\nfragment');
	}
}

checkClose(new PassThrough(), 'first', function (reader) {
	reader.close();
	reader.close();
});

checkClose(new PassThrough(), 'first', function (reader) {
	reader.pause();
	setImmediate(function () {
		reader.close();
	});
});

checkClose(__dirname + '/examples/example.txt', 'Lorem', function (reader) {
	reader.close();
	reader.pause();
});

var opening = new LineByLineReader(__dirname + '/examples/example.txt');
var fileEvents = [];
var openingTimeout = setTimeout(function () {
	assert.fail('Timed out closing a pending file');
}, 3000);

opening.on('open', function () {
	fileEvents.push('open');
});
opening.on('end', function () {
	clearTimeout(openingTimeout);
	assert.deepStrictEqual(fileEvents, ['close']);
	completed++;
});
setImmediate(function () {
	opening._readStream.once('close', function () {
		fileEvents.push('close');
	});
	opening.close();
});

process.on('exit', function () {
	assert.strictEqual(completed, 10);
});
