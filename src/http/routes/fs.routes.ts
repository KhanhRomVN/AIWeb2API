import { Router } from 'express';
import { listDirectories } from '../controllers/fs.controller';

const router = Router();

router.get('/list', listDirectories);

export default router;
