import { filesLocation, logFile, readDir } from '~/lib/files';
import { loggerName } from '~/lib/logger';
import createDashboard from '~/model/Dashboard';
import { findAllProcessing } from '~/model/ProcessingModel';

import express from 'express';

import type { Stats } from 'node:fs';
import fs from 'node:fs/promises';

const router = express.Router();

// `fs.Stats` exposes `atime`, `mtime`, `ctime` and `birthtime` as non-enumerable
// getters, so `JSON.stringify` drops them. Serialize them explicitly to keep
// the date fields in the API response.
const serializeFile = ({ file, stats }: { file: string; stats: Stats }) => ({
    file,
    stats: {
        ...stats,
        atime: stats.atime.toISOString(),
        mtime: stats.mtime.toISOString(),
        ctime: stats.ctime.toISOString(),
        birthtime: stats.birthtime.toISOString(),
    },
});

router.get('/dashboard', (req, res) => {
    createDashboard().then((value) => {
        res.json(value);
    });
});

router.get('/database', (req, res) => {
    let page = 1;
    if (req.query.page && Number(req.query.page) > 1) {
        page = Number(req.query.page);
    }
    res.json(findAllProcessing(page));
});

router.get('/logs', (req, res) => {
    res.json(loggerName);
});

router.get('/logs/:name/:level', (req, res) => {
    const { name, level } = req.params;

    if (!name || !level) {
        res.status(400).send();
        return;
    }

    if (!loggerName.includes(name) || !['combined', 'debug'].includes(level)) {
        res.status(400).send();
        return;
    }

    let fileName = name === 'default' ? 'combined.log' : `${name}-combined.log`;

    if (level === 'debug') {
        fileName = name === 'default' ? 'debug.log' : `${name}-debug.log`;
    }

    fs.readFile(logFile(fileName)).then((value) => {
        res.send(value);
    });
});

router.get('/files', (req, res) => {
    Promise.all([readDir(filesLocation.upload), readDir(filesLocation.tmp), readDir(filesLocation.download)]).then(
        ([upload, tmp, download]) => {
            res.json({
                upload: upload.map(serializeFile),
                tmp: tmp.map(serializeFile),
                download: download.map(serializeFile),
            });
        },
    );
});

router.get('/', (req, res) => {
    res.json({ status: 200 });
});

export default router;
