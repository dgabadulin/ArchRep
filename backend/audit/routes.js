'use strict';

const express = require('express');
const { listChanges, getChange, entityHistory, exportChanges } = require('./queries');
const { entityMeta, tableLabel, entityPermission } = require('./meta');
const { buildExcelBuffer } = require('../excelHelper');

function decorate(row) {
  if (!row) return row;
  return { ...row, entity_label: tableLabel(row.entity_type) };
}

function canReadEntity(req, entityType) {
  const required = entityPermission(entityType);
  if (!required) return true;
  return Array.isArray(req.permissions) && req.permissions.includes(required);
}

function createAuditRouter(pool) {
  const router = express.Router();

  router.get('/meta', (req, res) => {
    res.json(entityMeta());
  });

  router.get('/entity/:entityType/:id', async (req, res) => {
    try {
      const { entityType, id } = req.params;
      if (!canReadEntity(req, entityType)) {
        return res.status(403).json({ error: 'Недостаточно прав для истории этой сущности' });
      }
      const rows = await entityHistory(pool, entityType, id, req.query.limit);
      res.json({ entity_type: entityType, entity_label: tableLabel(entityType), rows: rows.map(decorate) });
    } catch (err) {
      console.error('[audit] entity history:', err.message);
      res.status(500).json({ error: 'Не удалось прочитать историю изменений' });
    }
  });

  router.get('/:id', async (req, res) => {
    try {
      const row = await getChange(pool, req.params.id);
      if (!row) return res.status(404).json({ error: 'Запись аудита не найдена' });
      res.json(decorate(row));
    } catch (err) {
      console.error('[audit] get:', err.message);
      res.status(500).json({ error: 'Не удалось прочитать запись аудита' });
    }
  });

  router.get('/', async (req, res) => {
    try {
      if (req.query.excel === '1' || req.query.excel === 'true') {
        const rows = await exportChanges(pool, req.query);
        const flat = rows.map((row) => ({
          id: row.id,
          changed_at: row.changed_at,
          actor: row.actor_display_name || row.actor_login || '',
          db_user: row.db_user,
          entity: tableLabel(row.entity_type),
          entity_code: row.entity_code || '',
          action: row.action,
          source: row.source,
          fields: Array.isArray(row.changed_fields) ? row.changed_fields.join(', ') : '',
          context: row.context ? JSON.stringify(row.context) : '',
        }));
        const buffer = buildExcelBuffer(flat, 'Аудит изменений');
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename="audit-changes.xlsx"');
        return res.send(buffer);
      }
      const data = await listChanges(pool, req.query);
      res.json({ ...data, rows: data.rows.map(decorate) });
    } catch (err) {
      console.error('[audit] list:', err.message);
      res.status(500).json({ error: 'Не удалось прочитать журнал аудита' });
    }
  });

  return router;
}

module.exports = { createAuditRouter };
