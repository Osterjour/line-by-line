/*
 * Line By Line
 *
 * A NodeJS module that helps you reading large text files, line by line,
 * without buffering the files into memory.
 *
 * Copyright (c) 2012 Markus von der Wehd <mvdw@mwin.de>
 * MIT License, see LICENSE.txt, see http://www.opensource.org/licenses/mit-license.php
 */

var stream = require('stream');
var StringDecoder = require('string_decoder').StringDecoder;
var path = require('path');
var fs = require('fs');
var events = require("events");

// let's make sure we have a setImmediate function (node.js <0.10)
if (typeof global.setImmediate == 'undefined') { setImmediate = process.nextTick;}

var LineByLineReader = function (filepath, options) {
	var self = this;

	this._encoding = options && options.encoding || 'utf8';
	if (filepath instanceof stream.Readable) {
		this._readStream = filepath;
	}
	else {
		this._readStream = null;
		this._filepath = path.normalize(filepath);
		this._streamOptions = { encoding: this._encoding };

		if (options && options.start) {
			this._streamOptions.start = options.start;
		}

		if (options && options.end) {
			this._streamOptions.end = options.end;
		}
	}
	this._skipEmptyLines = options && options.skipEmptyLines || false;

	this._lines = [];
	this._lineFragment = '';
	this._paused = false;
	this._closed = false;
	this._end = false;
	this._ended = false;
	this.decoder = new StringDecoder(this._encoding);

	events.EventEmitter.call(this);

	setImmediate(function () {
		if (!self._closed) {
			self._initStream();
		}
	});
};

LineByLineReader.prototype = Object.create(events.EventEmitter.prototype, {
	constructor: {
		value: LineByLineReader,
		enumerable: false
	}
});

LineByLineReader.prototype._initStream = function () {
	var self = this,
		previousEndedWithCR = false,
		readStream = this._readStream ? this._readStream :
			fs.createReadStream(this._filepath, this._streamOptions);

	function fileDone() {
		self._waitingForClose = false;
		if (self._closed) {
			setImmediate(self.end.bind(self));
		}
	}

	// Files can still be opening when close() is called. Older Node
	// versions emit only error if opening fails.
	if (this._filepath) {
		this._waitingForClose = true;
		readStream.once('close', fileDone);
		readStream.once('error', fileDone);
	}

	readStream.on('error', function (err) {
		self.emit('error', err);
	});

	readStream.on('open', function () {
		if (!self._closed) {
			self.emit('open');
		}
	});

	readStream.on('data', function (data) {
		if (self._closed) {
			return;
		}
		self._readStream.pause();
		var dataAsString = data;
		if (data instanceof Buffer) {
			dataAsString = self.decoder.write(data);
		}
		// A CR at the end of the previous chunk already ended the line.
		// The decoder can return an empty string between characters.
		if (dataAsString.length) {
			if (previousEndedWithCR && dataAsString.charAt(0) === '\n') {
				dataAsString = dataAsString.slice(1);
			}
			previousEndedWithCR = dataAsString.slice(-1) === '\r';
		}
		self._lines = self._lines.concat(dataAsString.split(/(?:\n|\r\n|\r)/g));

		self._lines[0] = self._lineFragment + self._lines[0];
		self._lineFragment = self._lines.pop() || '';

		setImmediate(function () {
			self._nextLine();
		});
	});

	readStream.on('end', function () {
		self._end = true;

		setImmediate(function () {
			self._nextLine();
		});
	});

	this._readStream = readStream;
};

LineByLineReader.prototype._nextLine = function () {
	var self = this,
		line;

	if (this._paused || this._closed) {
		return;
	}

	if (this._lines.length === 0) {
		if (this._end) {
			if (this._lineFragment) {
				this.emit('line', this._lineFragment);
				this._lineFragment = '';
			}
			if (!this._paused && !this._closed) {
				this.end();
			}
		} else {
			this._readStream.resume();
		}
		return;
	}

	line = this._lines.shift();

	if (!this._skipEmptyLines || line.length > 0) {
		this.emit('line', line);
	}

	setImmediate(function () {
		if (!this._paused) {
			self._nextLine();
		}
	});
};

LineByLineReader.prototype.pause = function () {
	this._paused = true;
};

LineByLineReader.prototype.resume = function () {
	var self = this;

	this._paused = false;

	setImmediate(function () {
		self._nextLine();
	});
};

LineByLineReader.prototype.end = function () {
	if (!this._ended){
		this._ended = true;
		this.emit('end');
	}
};

LineByLineReader.prototype.close = function () {
	var input = this._readStream;

	if (this._closed) {
		return;
	}

	// Unlike EOF, close discards pending lines even while paused.
	this._closed = true;
	this._lines = [];
	this._lineFragment = '';

	// Custom streams need not emit close.
	if (!this._waitingForClose) {
		setImmediate(this.end.bind(this));
	}

	if (input) {
		if (typeof input.destroy === 'function') {
			input.destroy();
		} else {
			// Older Node Readables do not always implement destroy().
			input.pause();
		}
	}
};

module.exports = LineByLineReader;
