/*
 * PubMed-tracker - PubMed multi-domain literature tracker
 * Copyright (C) 2026 yeahzelin <yeahzelin@gmail.com>
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 * This file is part of PubMed-tracker, distributed WITHOUT ANY WARRANTY.
 * See the LICENSE file (GNU GPL v3) for the full terms.
 */
'use strict';

/* --------------------------------------------------------------------------
 * 期刊分区 / 影响因子参考表
 *
 * 主键为 ISSN（PubMed XML 里 <ISSN> 与 <ISSNLinking> 都会被索引），
 * 名称/缩写作为兜底，且必须「规范化后全等」才算命中——旧版用子串模糊匹配
 * 会让 "J Dent" 蹭到 "J Dent Res" 的影响因子，这里彻底禁掉。
 *
 * 内置表数值为 2023–2024 JCR 量级的参考值，仅用于快速分层，不作学术引用依据。
 * 三层数据源，后者覆盖前者：
 *   ① 内置口腔医学种子表（按领域勾选，离线可用）
 *   ② 在线分区表（中科院 / 新锐分区 + JCR 影响因子，按学科从 GitHub 按需拉取）
 *   ③ 用户自备 CSV（最高优先级）
 *
 * 各领域的期刊以「领域分组」组织，便于领域勾选面板与按学科筛选。
 * 字段：[ 刊名, ISSN列表, IF, JCR分区, 中科院大类分区 ]
 * ----------------------------------------------------------------------- */

var DOMAINS = {
  dental: '口腔综合 / 基础',
  omfr: '口腔颌面影像',
  ortho: '正畸',
  omfs: '颌面外科 / 肿瘤',
  radio: '放射 / 医学影像',
  ai: 'AI / 信息学',
  gen: '综合大刊'
};

/* SEED_BY_DOMAIN：各领域的期刊（[刊名, ISSN列表, IF, JCR分区, 中科院大类分区]） */
var SEED_BY_DOMAIN = {
  dental: { label: DOMAINS.dental, journals: [
    ['Periodontology 2000', ['0906-6713', '1600-0757'], 13.5, 'Q1', 1],
    ['International Journal of Oral Science', ['1674-2818', '2049-3169'], 9.9, 'Q1', 1],
    ['Journal of Dental Research', ['0022-0345', '1544-0591'], 5.7, 'Q1', 1],
    ['Journal of Clinical Periodontology', ['0303-6979', '1600-051X'], 5.8, 'Q1', 1],
    ['Journal of Dentistry', ['0300-5712', '1879-176X'], 4.8, 'Q1', 1],
    ['Japanese Dental Science Review', ['1882-7616', '1882-7616'], 5.6, 'Q1', 1],
    ['Dental Materials', ['0109-5641', '1879-0097'], 4.6, 'Q1', 1],
    ['International Endodontic Journal', ['0143-2885', '1365-2591'], 5.4, 'Q1', 1],
    ['Clinical Oral Implants Research', ['0905-7161', '1600-0501'], 4.8, 'Q1', 1],
    ['Journal of Prosthetic Dentistry', ['0022-3913', '1097-6841'], 4.6, 'Q1', 1],
    ['Journal of Periodontology', ['0022-3492', '1943-3670'], 4.2, 'Q1', 1],
    ['Journal of Periodontal Research', ['0022-3484', '1600-0765'], 3.4, 'Q1', 2],
    ['Clinical Implant Dentistry and Related Research', ['1523-0899', '1708-8208'], 3.8, 'Q1', 1],
    ['Oral Diseases', ['1354-523X', '1601-0825'], 3.6, 'Q1', 2],
    ['Journal of Endodontics', ['0099-2399', '1878-3554'], 3.5, 'Q1', 1],
    ['Journal of Oral Rehabilitation', ['0305-182X', '1365-2842'], 3.3, 'Q1', 2],
    ['Clinical Oral Investigations', ['1432-6981', '1436-3771'], 3.1, 'Q1', 2],
    ['Journal of Dental Sciences', ['1991-7902', '2213-8862'], 3.0, 'Q1', 2],
    ['Journal of the American Dental Association', ['0002-8177', '1943-4723'], 2.9, 'Q1', 2],
    ['BMC Oral Health', ['1472-6831'], 2.6, 'Q1', 2],
    ['Journal of Esthetic and Restorative Dentistry', ['1496-4155', '1708-8240'], 3.2, 'Q1', 2],
    ['Caries Research', ['0008-6568', '1421-976X'], 2.8, 'Q2', 2],
    ['Community Dentistry and Oral Epidemiology', ['0301-5661', '1600-0528'], 2.6, 'Q1', 2],
    ['Journal of Oral Pathology & Medicine', ['0904-2512', '1600-0714'], 2.6, 'Q2', 3],
    ['Journal of Prosthodontics', ['1059-941X', '1532-849X'], 2.7, 'Q2', 3],
    ['Archives of Oral Biology', ['0003-9969', '1879-1506'], 2.3, 'Q2', 3],
    ['International Journal of Paediatric Dentistry', ['0960-7439', '1365-263X'], 2.5, 'Q2', 3],
    ['Dental Traumatology', ['1600-4469', '1600-9657'], 2.5, 'Q2', 3],
    ['European Journal of Oral Sciences', ['0909-8836', '1600-0722'], 2.0, 'Q2', 3],
    ['Operative Dentistry', ['0361-7734', '1559-2863'], 2.1, 'Q2', 3],
    ['Odontology', ['1618-1247', '1618-1255'], 2.2, 'Q2', 3],
    ['Journal of Applied Oral Science', ['1678-7757', '1678-7765'], 2.0, 'Q2', 3],
    ['Head & Face Medicine', ['1746-160X'], 2.9, 'Q2', 2],
    ['International Journal of Oral & Maxillofacial Implants', ['0882-2786', '1942-4434'], 2.0, 'Q2', 3],
    ['Clinical and Experimental Dental Research', ['2057-4347'], 2.2, 'Q2', 3],
    ['Journal of Adhesive Dentistry', ['1461-5185', '1757-9988'], 2.2, 'Q2', 3],
    ['Dental Materials Journal', ['0287-4547', '1881-1361'], 1.9, 'Q3', 4],
    ['International Journal of Prosthodontics', ['0893-2174', '1942-4426'], 1.7, 'Q3', 4],
    ['Quintessence International', ['0033-6572', '1936-7163'], 1.6, 'Q3', 4],
    ['European Journal of Dentistry', ['1305-7456', '1305-7464'], 1.7, 'Q3', 4],
    ['Gerodontology', ['0734-0664', '1741-2358'], 2.0, 'Q3', 4],
    ['Australian Dental Journal', ['0045-0421', '1834-7819'], 1.9, 'Q3', 4],
    ['Journal of Oral Science', ['1343-4934', '1880-4926'], 1.6, 'Q3', 4],
    ['Brazilian Oral Research', ['1806-8324', '1807-3107'], 1.7, 'Q3', 4],
    ['Journal of Oral Implantology', ['0160-6972', '1548-1336'], 1.2, 'Q3', 4],
    ['International Journal of Periodontics & Restorative Dentistry', ['0198-7569', '1945-3388'], 1.3, 'Q3', 4],
    ['Special Care in Dentistry', ['0275-1879', '1754-4505'], 1.4, 'Q4', 4],
    ['Brazilian Dental Journal', ['0103-6440', '1806-4760'], 1.3, 'Q4', 4],
    ['Journal of Contemporary Dental Practice', ['1526-3711'], 0.7, 'Q4', 4],
    ['Journal of Conservative Dentistry', ['0972-0707', '0974-5203'], 0.8, 'Q4', 4],
    ['Journal of Indian Society of Periodontology', ['0972-124X', '0975-1580'], 0.9, 'Q4', 4],
    ['Journal of Oral and Maxillofacial Pathology', ['0973-029X', '1998-393X'], 0.9, 'Q4', 4]
  ] },
  omfr: { label: DOMAINS.omfr, journals: [
    ['Dentomaxillofacial Radiology', ['0250-832X', '1476-542X'], 3.0, 'Q1', 2],
    ['Oral Surgery Oral Medicine Oral Pathology and Oral Radiology', ['2212-4403', '2212-4411'], 2.2, 'Q2', 3],
    ['Imaging Science in Dentistry', ['2233-7822', '2233-7830'], 1.6, 'Q3', 4]
  ] },
  ortho: { label: DOMAINS.ortho, journals: [
    ['American Journal of Orthodontics and Dentofacial Orthopedics', ['0889-5406', '1097-6752'], 2.7, 'Q1', 2],
    ['Progress in Orthodontics', ['1723-7785', '2196-1042'], 3.4, 'Q1', 2],
    ['European Journal of Orthodontics', ['0141-5387', '1460-2210'], 2.9, 'Q1', 2],
    ['Orthodontics & Craniofacial Research', ['1601-6335', '1601-6343'], 2.6, 'Q2', 3],
    ['Angle Orthodontist', ['0003-3219', '1945-7103'], 2.1, 'Q2', 3],
    ['Korean Journal of Orthodontics', ['2234-7518', '2005-372X'], 2.3, 'Q2', 3],
    ['Journal of Orthodontics', ['1465-3125', '1465-3133'], 1.9, 'Q3', 4],
    ['Seminars in Orthodontics', ['1073-8746', '1558-4631'], 1.3, 'Q3', 4]
  ] },
  omfs: { label: DOMAINS.omfs, journals: [
    ['International Journal of Oral and Maxillofacial Surgery', ['0901-5027', '1399-0020'], 2.4, 'Q2', 3],
    ['Journal of Oral and Maxillofacial Surgery', ['0278-2391', '1531-5053'], 2.0, 'Q2', 3],
    ['Journal of Cranio-Maxillofacial Surgery', ['1010-5182', '1878-4119'], 2.2, 'Q2', 3],
    ['British Journal of Oral & Maxillofacial Surgery', ['0266-4356', '1532-1940'], 1.8, 'Q3', 4],
    ['Journal of Stomatology Oral and Maxillofacial Surgery', ['2468-7855', '2468-7855'], 1.9, 'Q3', 4],
    ['Journal of Craniofacial Surgery', ['1049-2275', '1536-3732'], 1.0, 'Q4', 4],
    ['Cleft Palate Craniofacial Journal', ['1055-6656', '1545-1569'], 1.2, 'Q3', 4],
    ['Oral Oncology', ['1368-8375', '1879-0593'], 4.4, 'Q1', 1],
    ['Head & Neck', ['1043-3074', '1097-0347'], 2.6, 'Q1', 2],
    ['Oral and Maxillofacial Surgery Clinics of North America', ['1042-3699', '1558-1365'], 1.5, 'Q3', 4]
  ] },
  radio: { label: DOMAINS.radio, journals: [
    ['Radiology', ['0033-8419', '1527-1315'], 12.1, 'Q1', 1],
    ['Investigative Radiology', ['0020-9996', '1536-0210'], 7.0, 'Q1', 1],
    ['RadioGraphics', ['0271-5333', '1527-1323'], 5.2, 'Q1', 1],
    ['European Radiology', ['0938-7994', '1432-1084'], 4.7, 'Q1', 1],
    ['Korean Journal of Radiology', ['1229-6929', '2005-8330'], 4.4, 'Q1', 1],
    ['Insights into Imaging', ['1869-4101'], 4.1, 'Q1', 1],
    ['Medical Image Analysis', ['1361-8415', '1361-8423'], 10.7, 'Q1', 1],
    ['IEEE Transactions on Medical Imaging', ['0278-0062', '1558-254X'], 8.9, 'Q1', 1],
    ['American Journal of Neuroradiology', ['0195-6108', '1936-959X'], 3.0, 'Q1', 2],
    ['European Journal of Radiology', ['0720-048X', '1872-7727'], 3.2, 'Q2', 2],
    ['Journal of Magnetic Resonance Imaging', ['1053-1807', '1522-2586'], 3.3, 'Q1', 2],
    ['Academic Radiology', ['1076-6332', '1878-4046'], 3.8, 'Q1', 2],
    ['Medical Physics', ['0094-2405', '2473-4209'], 3.2, 'Q1', 2],
    ['Physics in Medicine and Biology', ['0031-9155', '1361-6560'], 3.3, 'Q2', 2],
    ['Computerized Medical Imaging and Graphics', ['0895-6111', '1879-0771'], 5.4, 'Q1', 2],
    ['Journal of Imaging Informatics in Medicine', ['2948-2925', '2948-2933'], 2.9, 'Q2', 3],
    ['Journal of Digital Imaging', ['0897-1889', '1618-727X'], 2.9, 'Q2', 3],
    ['Quantitative Imaging in Medicine and Surgery', ['2223-4292', '2223-4306'], 2.9, 'Q2', 3],
    ['Skeletal Radiology', ['0364-2348', '1432-2161'], 2.0, 'Q2', 3],
    ['Clinical Radiology', ['0009-9260', '1365-229X'], 2.1, 'Q2', 3],
    ['Diagnostics', ['2075-4418'], 3.0, 'Q2', 3]
  ] },
  ai: { label: DOMAINS.ai, journals: [
    ['Nature Machine Intelligence', ['2522-5839'], 18.8, 'Q1', 1],
    ['Lancet Digital Health', ['2589-7500'], 23.8, 'Q1', 1],
    ['npj Digital Medicine', ['2398-6352'], 12.4, 'Q1', 1],
    ['Journal of Medical Internet Research', ['1438-8871', '1439-4456'], 5.8, 'Q1', 1],
    ['Computers in Biology and Medicine', ['0010-4825', '1879-0534'], 7.0, 'Q1', 1],
    ['Artificial Intelligence in Medicine', ['0933-3657', '1873-2860'], 6.1, 'Q1', 1],
    ['IEEE Journal of Biomedical and Health Informatics', ['2168-2194', '2168-2208'], 6.7, 'Q1', 1],
    ['Computer Methods and Programs in Biomedicine', ['0169-2607', '1872-7565'], 4.9, 'Q1', 2],
    ['Expert Systems with Applications', ['0957-4174', '1873-6793'], 7.5, 'Q1', 1],
    ['Sensors', ['1424-8220'], 3.4, 'Q2', 3],
    ['Bioengineering', ['2306-5354'], 3.8, 'Q2', 3],
    ['Applied Sciences', ['2076-3417'], 2.5, 'Q3', 4],
    ['Journal of Personalized Medicine', ['2075-4426'], 3.0, 'Q2', 3]
  ] },
  gen: { label: DOMAINS.gen, journals: [
    ['Nature', ['0028-0836', '1476-4687'], 50.5, 'Q1', 1],
    ['Science', ['0036-8075', '1095-9203'], 44.7, 'Q1', 1],
    ['Nature Medicine', ['1078-8956', '1546-170X'], 58.7, 'Q1', 1],
    ['Nature Communications', ['2041-1723'], 14.7, 'Q1', 1],
    ['Nature Biomedical Engineering', ['2157-846X'], 26.8, 'Q1', 1],
    ['New England Journal of Medicine', ['0028-4793', '1533-4406'], 96.2, 'Q1', 1],
    ['The Lancet', ['0140-6736', '1474-547X'], 98.4, 'Q1', 1],
    ['JAMA', ['0098-7484', '1538-3598'], 63.1, 'Q1', 1],
    ['BMJ', ['0959-8138', '1756-1833'], 93.6, 'Q1', 1],
    ['eClinicalMedicine', ['2589-5370'], 9.6, 'Q1', 1],
    ['Scientific Reports', ['2045-2322'], 3.8, 'Q1', 3],
    ['PLOS ONE', ['1932-6203'], 2.9, 'Q1', 3],
    ['Journal of Clinical Medicine', ['2077-0383'], 3.0, 'Q2', 3],
    ['Cancers', ['2072-6694'], 4.5, 'Q1', 2],
    ['Frontiers in Oncology', ['2234-943X'], 3.5, 'Q2', 2],
    ['Frontiers in Medicine', ['2296-858X'], 3.1, 'Q2', 3],
    ['Frontiers in Bioengineering and Biotechnology', ['2296-4185'], 4.3, 'Q2', 3],
    ['Heliyon', ['2405-8440'], 3.4, 'Q3', 3],
    ['Medicine', ['0025-7974', '1536-5964'], 1.3, 'Q3', 4],
    ['Cureus', ['2168-8184'], 1.0, 'Q4', 4],
    ['PeerJ', ['2167-8359'], 2.3, 'Q2', 3],
    ['BMC Medical Imaging', ['1471-2342'], 2.7, 'Q2', 3],
    ['BMC Medical Informatics and Decision Making', ['1472-6947'], 3.3, 'Q2', 3]
  ] }
};

/* ---------- 索引 ---------- */
var JIDX = { byIssn: Object.create(null), byName: Object.create(null), src: Object.create(null) };

function normJName(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(the|of|for|and|a|an|in|on)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normIssn(s) {
  var t = String(s || '').toUpperCase().replace(/[^0-9X]/g, '');
  if (t.length !== 8) return '';
  return t.slice(0, 4) + '-' + t.slice(4);
}

function jrRegister(name, issns, ifv, q, cas, src, domain, extra) {
  var qq = (q && /^Q[1-4]$/.test(q)) ? q : null;
  var rec = { name: name, if: ifv, q: qq, quartile: qq || 'NA', cas: cas || 0, src: src || 'builtin', domain: domain || null };
  if (extra) for (var e in extra) if (Object.prototype.hasOwnProperty.call(extra, e)) rec[e] = extra[e];
  for (var i = 0; i < (issns || []).length; i++) {
    var k = normIssn(issns[i]);
    if (k) JIDX.byIssn[k] = rec;
  }
  var nk = normJName(name);
  if (nk) JIDX.byName[nk] = rec;
  return rec;
}

/* 常见 ISO 缩写别名（PubMed 的 ISOAbbreviation 与全名不同，需显式登记） */
var ALIAS = {
  'j dent res': 'Journal of Dental Research',
  'j clin periodontol': 'Journal of Clinical Periodontology',
  'j dent': 'Journal of Dentistry',
  'j periodontol': 'Journal of Periodontology',
  'j periodontal res': 'Journal of Periodontal Research',
  'j prosthet dent': 'Journal of Prosthetic Dentistry',
  'j prosthodont': 'Journal of Prosthodontics',
  'j endod': 'Journal of Endodontics',
  'int endod j': 'International Endodontic Journal',
  'dent mater': 'Dental Materials',
  'dent mater j': 'Dental Materials Journal',
  'clin oral implants res': 'Clinical Oral Implants Research',
  'clin oral investig': 'Clinical Oral Investigations',
  'clin implant dent relat res': 'Clinical Implant Dentistry and Related Research',
  'int j oral sci': 'International Journal of Oral Science',
  'oral dis': 'Oral Diseases',
  'j oral rehabil': 'Journal of Oral Rehabilitation',
  'j oral pathol med': 'Journal of Oral Pathology & Medicine',
  'arch oral biol': 'Archives of Oral Biology',
  'caries res': 'Caries Research',
  'community dent oral epidemiol': 'Community Dentistry and Oral Epidemiology',
  'dent traumatol': 'Dental Traumatology',
  'int j paediatr dent': 'International Journal of Paediatric Dentistry',
  'eur j oral sci': 'European Journal of Oral Sciences',
  'oper dent': 'Operative Dentistry',
  'j appl oral sci': 'Journal of Applied Oral Science',
  'head face med': 'Head & Face Medicine',
  'int j oral maxillofac implants': 'International Journal of Oral & Maxillofacial Implants',
  'clin exp dent res': 'Clinical and Experimental Dental Research',
  'j adhes dent': 'Journal of Adhesive Dentistry',
  'int j prosthodont': 'International Journal of Prosthodontics',
  'quintessence int': 'Quintessence International',
  'eur j dent': 'European Journal of Dentistry',
  'aust dent j': 'Australian Dental Journal',
  'j oral sci': 'Journal of Oral Science',
  'braz oral res': 'Brazilian Oral Research',
  'braz dent j': 'Brazilian Dental Journal',
  'j oral implantol': 'Journal of Oral Implantology',
  'spec care dentist': 'Special Care in Dentistry',
  'j esthet restor dent': 'Journal of Esthetic and Restorative Dentistry',
  'j dent sci': 'Journal of Dental Sciences',
  'j am dent assoc': 'Journal of the American Dental Association',
  'jpn dent sci rev': 'Japanese Dental Science Review',
  'periodontol 2000': 'Periodontology 2000',
  'bmc oral health': 'BMC Oral Health',
  'j contemp dent pract': 'Journal of Contemporary Dental Practice',
  'j conserv dent': 'Journal of Conservative Dentistry',
  'j indian soc periodontol': 'Journal of Indian Society of Periodontology',
  'j oral maxillofac pathol': 'Journal of Oral and Maxillofacial Pathology',
  'gerodontology': 'Gerodontology',
  'odontology': 'Odontology',

  'dentomaxillofac radiol': 'Dentomaxillofacial Radiology',
  'dento maxillo facial radiology': 'Dentomaxillofacial Radiology',
  'oral surg oral med oral pathol oral radiol': 'Oral Surgery Oral Medicine Oral Pathology and Oral Radiology',
  'imaging sci dent': 'Imaging Science in Dentistry',

  'am j orthod dentofacial orthop': 'American Journal of Orthodontics and Dentofacial Orthopedics',
  'prog orthod': 'Progress in Orthodontics',
  'eur j orthod': 'European Journal of Orthodontics',
  'orthod craniofac res': 'Orthodontics & Craniofacial Research',
  'angle orthod': 'Angle Orthodontist',
  'korean j orthod': 'Korean Journal of Orthodontics',
  'j orthod': 'Journal of Orthodontics',
  'semin orthod': 'Seminars in Orthodontics',

  'int j oral maxillofac surg': 'International Journal of Oral and Maxillofacial Surgery',
  'j oral maxillofac surg': 'Journal of Oral and Maxillofacial Surgery',
  'j craniomaxillofac surg': 'Journal of Cranio-Maxillofacial Surgery',
  'br j oral maxillofac surg': 'British Journal of Oral & Maxillofacial Surgery',
  'j stomatol oral maxillofac surg': 'Journal of Stomatology Oral and Maxillofacial Surgery',
  'j craniofac surg': 'Journal of Craniofacial Surgery',
  'cleft palate craniofac j': 'Cleft Palate Craniofacial Journal',
  'oral oncol': 'Oral Oncology',
  'head neck': 'Head & Neck',
  'oral maxillofac surg clin north am': 'Oral and Maxillofacial Surgery Clinics of North America',

  'radiology': 'Radiology',
  'invest radiol': 'Investigative Radiology',
  'radiographics': 'RadioGraphics',
  'eur radiol': 'European Radiology',
  'korean j radiol': 'Korean Journal of Radiology',
  'insights imaging': 'Insights into Imaging',
  'med image anal': 'Medical Image Analysis',
  'ieee trans med imaging': 'IEEE Transactions on Medical Imaging',
  'ajnr am j neuroradiol': 'American Journal of Neuroradiology',
  'eur j radiol': 'European Journal of Radiology',
  'j magn reson imaging': 'Journal of Magnetic Resonance Imaging',
  'acad radiol': 'Academic Radiology',
  'med phys': 'Medical Physics',
  'phys med biol': 'Physics in Medicine and Biology',
  'comput med imaging graph': 'Computerized Medical Imaging and Graphics',
  'j imaging inform med': 'Journal of Imaging Informatics in Medicine',
  'j digit imaging': 'Journal of Digital Imaging',
  'quant imaging med surg': 'Quantitative Imaging in Medicine and Surgery',
  'skeletal radiol': 'Skeletal Radiology',
  'clin radiol': 'Clinical Radiology',
  'diagnostics': 'Diagnostics',

  'nat mach intell': 'Nature Machine Intelligence',
  'lancet digit health': 'Lancet Digital Health',
  'npj digit med': 'npj Digital Medicine',
  'j med internet res': 'Journal of Medical Internet Research',
  'comput biol med': 'Computers in Biology and Medicine',
  'artif intell med': 'Artificial Intelligence in Medicine',
  'ieee j biomed health inform': 'IEEE Journal of Biomedical and Health Informatics',
  'comput methods programs biomed': 'Computer Methods and Programs in Biomedicine',
  'expert syst appl': 'Expert Systems with Applications',
  'sensors': 'Sensors',
  'sensors basel': 'Sensors',
  'bioengineering': 'Bioengineering',
  'bioengineering basel': 'Bioengineering',
  'appl sci': 'Applied Sciences',
  'j pers med': 'Journal of Personalized Medicine',

  'nature': 'Nature',
  'science': 'Science',
  'nat med': 'Nature Medicine',
  'nat commun': 'Nature Communications',
  'nat biomed eng': 'Nature Biomedical Engineering',
  'n engl j med': 'New England Journal of Medicine',
  'lancet': 'The Lancet',
  'jama': 'JAMA',
  'bmj': 'BMJ',
  'eclinicalmedicine': 'eClinicalMedicine',
  'sci rep': 'Scientific Reports',
  'plos one': 'PLOS ONE',
  'j clin med': 'Journal of Clinical Medicine',
  'cancers': 'Cancers',
  'cancers basel': 'Cancers',
  'front oncol': 'Frontiers in Oncology',
  'front med': 'Frontiers in Medicine',
  'front bioeng biotechnol': 'Frontiers in Bioengineering and Biotechnology',
  'heliyon': 'Heliyon',
  'medicine': 'Medicine',
  'medicine baltimore': 'Medicine',
  'cureus': 'Cureus',
  'peerj': 'PeerJ',
  'bmc med imaging': 'BMC Medical Imaging',
  'bmc med inform decis mak': 'BMC Medical Informatics and Decision Making'
};

/* ==========================================================================
 * 在线分区表（GitHub 仓库 · 按学科按需拉取）
 *
 * 数据仓库结构（见 tools/build_journal_data.py 生成的 journal-rank-data）：
 *   manifest.json                index：版本 → 大类 → 小类，含条数与文件大小
 *   data/<edition>/<slug>.csv    每个大类一个文件，行内带小类 id
 *
 * 一个小类可能横跨多个大类文件（"计算机跨学科应用" 出现在 16 个大类里），
 * 所以 manifest 的每个小类都带 f = {大类slug: 条数}，勾小类时必须把 f 里
 * 列出的文件全部取回再本地过滤，否则覆盖率只有八成。
 *
 * 缓存落在 IndexedDB（见 store.js 的 JRStore），不进 localStorage——
 * 全量两万余条约 2 MB，localStorage 装不下。
 * ========================================================================== */

var JR_DEFAULT_REPO = 'yeahzelin/journal-rank-data';

/* 内存态：{ meta, rows }。rows 用短键存，两万条对象省下的开销不算少。
 * n=刊名 c=中文刊名 i=ISSN串 f=影响因子 q=JCR分区 k=大类分区 t=Top s=小类id w=预警 */
var JR_ONLINE = { meta: null, rows: [] };

/** 把 'owner/repo'、GitHub 链接、jsDelivr/raw 直链统一解析成候选基址列表 */
function jrParseSource(input) {
  var s = String(input || '').trim().replace(/\s+/g, '');
  if (!s) s = JR_DEFAULT_REPO;

  var owner = '', repo = '', ref = '';

  var m = s.match(/^https?:\/\/cdn\.jsdelivr\.net\/gh\/([^/@]+)\/([^/@]+)(?:@([^/]+))?\/?(.*)$/i);
  if (m) { owner = m[1]; repo = m[2]; ref = m[3] || ''; }
  if (!owner) {
    m = s.match(/^https?:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/?(.*)$/i);
    if (m) { owner = m[1]; repo = m[2]; ref = m[3]; }
  }
  if (!owner) {
    // 按路径分段解析，不用一条长正则——懒惰量词配可选尾巴会把仓库名截断
    m = s.match(/^https?:\/\/(?:www\.)?github\.com\/(.+)$/i);
    if (m) {
      var seg = m[1].split(/[?#]/)[0].split('/').filter(Boolean);
      if (seg.length >= 2) {
        owner = seg[0];
        repo = seg[1].replace(/\.git$/i, '');
        if ((seg[2] === 'tree' || seg[2] === 'blob') && seg[3]) ref = seg[3];
      }
    }
  }
  if (!owner) {
    m = s.match(/^([A-Za-z0-9][\w.-]*)\/([\w.-]+?)(?:@([\w./-]+))?$/);
    if (m) { owner = m[1]; repo = m[2]; ref = m[3] || ''; }
  }

  if (owner && repo) {
    var refs = ref ? [ref] : ['main', 'master'];
    var bases = [];
    // jsDelivr 优先：有 CDN 缓存、限流宽松；raw 兜底。两者都开放 CORS。
    for (var i = 0; i < refs.length; i++) {
      bases.push('https://cdn.jsdelivr.net/gh/' + owner + '/' + repo + '@' + refs[i] + '/');
      bases.push('https://raw.githubusercontent.com/' + owner + '/' + repo + '/' + refs[i] + '/');
    }
    return { kind: 'repo', owner: owner, repo: repo, ref: ref, label: owner + '/' + repo + (ref ? '@' + ref : ''), bases: bases };
  }

  // 兜底：当成任意静态目录处理（末尾可给 manifest.json，也可只给目录）
  if (/^https?:\/\//i.test(s)) {
    // 先摘掉 ?query / #hash——否则补斜杠会拼出 ".../?v=2/manifest.json"
    var base = s.split('#')[0].split('?')[0].replace(/manifest\.json$/i, '');
    if (!/\/$/.test(base)) base += '/';
    return { kind: 'url', label: base, bases: [base] };
  }
  return { kind: 'bad', label: s, bases: [] };
}

/** 依次尝试候选基址，第一个成功的胜出 */
function jrFetchFirst(bases, path, asJson) {
  var i = 0, lastErr = null;
  function step() {
    if (i >= bases.length) {
      return Promise.reject(lastErr || new Error(i18n('没有可用的取数地址')));
    }
    var base = bases[i++];
    return fetch(base + path, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return asJson ? r.json() : r.text();
    }).then(function (data) {
      return { base: base, data: data };
    }).catch(function (e) {
      lastErr = e;
      return step();
    });
  }
  return step();
}

/** 读取仓库索引。成功后返回 { base, manifest } */
function jrFetchManifest(input) {
  var src = jrParseSource(input);
  if (!src.bases.length) return Promise.reject(new Error(i18n('地址无法识别，请填 owner/repo 或完整链接')));
  return jrFetchFirst(src.bases, 'manifest.json', true).then(function (r) {
    var m = r.data;
    if (!m || !m.editions || !m.editions.length) throw new Error(i18n('manifest.json 里没有 editions'));
    return { base: r.base, manifest: m, src: src };
  });
}

/** 在 manifest 里按 id 找版本 */
function jrEdition(manifest, id) {
  var eds = (manifest && manifest.editions) || [];
  for (var i = 0; i < eds.length; i++) if (eds[i].id === id) return eds[i];
  return eds[0] || null;
}

/** 小类 id → { sub, group } 反查表 */
function jrSubIndex(edition) {
  var idx = {};
  (edition.groups || []).forEach(function (g) {
    (g.subs || []).forEach(function (s) { idx[s.id] = { sub: s, group: g }; });
  });
  return idx;
}

/**
 * 由勾选状态推出要下载哪些文件。
 * sel = { groups:[slug], subs:[subId] }
 * 返回 [{ slug, file, whole, bytes }]，whole=true 表示整份收下不必过滤。
 */
function jrPlanFetch(edition, sel) {
  var byslug = {};
  (edition.groups || []).forEach(function (g) { byslug[g.id] = g; });
  var subIdx = jrSubIndex(edition);
  var plan = {};

  (sel.groups || []).forEach(function (slug) {
    var g = byslug[slug];
    if (g) plan[slug] = { slug: slug, file: g.file, bytes: g.bytes || 0, whole: true };
  });
  (sel.subs || []).forEach(function (sid) {
    var hit = subIdx[sid];
    if (!hit) return;
    Object.keys(hit.sub.f || {}).forEach(function (slug) {
      var g = byslug[slug];
      if (!g) return;
      if (!plan[slug]) plan[slug] = { slug: slug, file: g.file, bytes: g.bytes || 0, whole: false };
    });
  });

  return Object.keys(plan).map(function (k) { return plan[k]; });
}

/** 勾选状态对应的预计条数（去重前，用于 UI 提示） */
function jrEstimate(edition, sel) {
  var byslug = {};
  (edition.groups || []).forEach(function (g) { byslug[g.id] = g; });
  var subIdx = jrSubIndex(edition);
  var n = 0, seen = {};
  (sel.groups || []).forEach(function (slug) {
    if (byslug[slug]) { n += byslug[slug].n || 0; seen[slug] = 1; }
  });
  (sel.subs || []).forEach(function (sid) {
    var hit = subIdx[sid];
    if (!hit) return;
    // 大类已整选的部分不重复计
    var f = hit.sub.f || {};
    Object.keys(f).forEach(function (slug) { if (!seen[slug]) n += f[slug]; });
  });
  var bytes = 0;
  jrPlanFetch(edition, sel).forEach(function (p) { bytes += p.bytes; });
  return { rows: n, bytes: bytes, files: jrPlanFetch(edition, sel).length };
}

/** 整份 CSV → 二维数组（数据里没有跨行字段，按行切足够安全；只认逗号） */
function parseCsvRows(text) {
  var lines = String(text).replace(/^\ufeff/, '').split(/\r?\n/);
  var out = [];
  for (var i = 0; i < lines.length; i++) {
    if (!lines[i]) continue;
    out.push(parseCsvLine(lines[i], true));
  }
  return out;
}

/**
 * 按勾选拉取数据。
 * onProgress(done, total, label) 用于 UI 进度条。
 * 返回 { rows, chunks, files }，rows 已跨文件去重。
 */
function jrPullSelection(base, manifest, sel, onProgress) {
  var edition = jrEdition(manifest, sel.edition);
  if (!edition) return Promise.reject(new Error(i18n('找不到指定的分区表版本')));
  var plan = jrPlanFetch(edition, sel);
  if (!plan.length) return Promise.reject(new Error(i18n('请先勾选至少一个学科或小类')));

  var subSet = {};
  (sel.subs || []).forEach(function (s) { subSet[s] = 1; });

  var done = 0;
  var chunks = [];

  function pull(p) {
    return fetch(base + p.file, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error(p.file + ' → HTTP ' + r.status);
      return r.text();
    }).then(function (text) {
      var rows = parseCsvRows(text);
      var head = rows.shift() || [];
      var ci = {};
      head.forEach(function (h, i) { ci[String(h).trim().toLowerCase()] = i; });
      var keep = [];
      for (var i = 0; i < rows.length; i++) {
        var c = rows[i];
        var subs = String(c[ci.sub] || '').split('|')
          .map(function (x) { return parseInt(x, 10); })
          .filter(function (x) { return x > 0; });
        if (!p.whole) {
          var hit = false;
          for (var j = 0; j < subs.length; j++) if (subSet[subs[j]]) { hit = true; break; }
          if (!hit) continue;
        }
        var ifv = parseFloat(c[ci['if']]);
        keep.push({
          n: (c[ci.name] || '').trim(),
          c: (c[ci.cnname] || '').trim(),
          i: (c[ci.issn] || '').trim(),
          f: isNaN(ifv) ? null : ifv,
          q: (c[ci.quartile] || '').trim(),
          k: parseInt(c[ci.cas], 10) || 0,
          t: (c[ci.top] || '') ? 1 : 0,
          s: subs,
          w: (c[ci.warn] || '').trim(),
          g: p.slug
        });
      }
      chunks.push({ id: sel.edition + ':' + p.slug, rows: keep });
      done++;
      if (onProgress) onProgress(done, plan.length, p.slug);
    });
  }

  // 三路并发：文件最大约 400 KB，再多并发对 CDN 也没好处
  var queue = plan.slice();
  function worker() {
    if (!queue.length) return Promise.resolve();
    return pull(queue.shift()).then(worker);
  }
  var lanes = [];
  for (var w = 0; w < Math.min(3, plan.length); w++) lanes.push(worker());

  return Promise.all(lanes).then(function () {
    // 跨文件去重：XR 的双大类刊会在两份文件里各出现一次，取更好的分区并合并小类
    var seen = {}, total = 0;
    chunks.forEach(function (ch) {
      var out = [];
      for (var i = 0; i < ch.rows.length; i++) {
        var r = ch.rows[i];
        var key = normIssn((r.i || '').split(';')[0]) || normJName(r.n);
        if (!key) continue;
        var prev = seen[key];
        if (prev) {
          if (r.k && (!prev.k || r.k < prev.k)) { prev.k = r.k; }
          if (r.t) prev.t = 1;
          for (var j = 0; j < r.s.length; j++) if (prev.s.indexOf(r.s[j]) < 0) prev.s.push(r.s[j]);
          continue;
        }
        seen[key] = r;
        out.push(r);
        total++;
      }
      ch.rows = out;
    });
    return { chunks: chunks, count: total, files: plan.length };
  });
}

/** 写入缓存并重建索引 */
function jrOnlineApply(chunks, meta) {
  return JRStore.replaceChunks(chunks).then(function () {
    return JRStore.setMeta(meta);
  }).then(function () {
    var rows = [];
    chunks.forEach(function (c) { rows = rows.concat(c.rows); });
    JR_ONLINE = { meta: meta, rows: rows };
    jrBuildIndex();
    return rows.length;
  });
}

/** 启动时从缓存恢复。失败不致命，回落到内置表 */
function jrOnlineBoot() {
  return JRStore.getMeta().then(function (meta) {
    if (!meta) return 0;
    return JRStore.allRows().then(function (rows) {
      JR_ONLINE = { meta: meta, rows: rows || [] };
      jrBuildIndex();
      return JR_ONLINE.rows.length;
    });
  }).catch(function (e) {
    console.warn('jrOnlineBoot', e);
    return 0;
  });
}

function jrOnlineClear() {
  return JRStore.clear().then(function () {
    return JRStore.setMeta(null);
  }).then(function () {
    JR_ONLINE = { meta: null, rows: [] };
    jrBuildIndex();
    return true;
  });
}

function jrOnlineInfo() {
  return JR_ONLINE.meta ? {
    meta: JR_ONLINE.meta,
    count: JR_ONLINE.rows.length
  } : null;
}

function jrBuildIndex() {
  JIDX.byIssn = Object.create(null);
  JIDX.byName = Object.create(null);

  // activeDomains 为 null 表示全部领域；否则只加载列出的领域
  var active = (typeof Settings !== 'undefined' && Settings.data && Settings.data.activeDomains) || null;
  function isActive(d) { return !active || active.indexOf(d) >= 0; }

  // 1) 内置种子（按领域过滤）
  for (var d in SEED_BY_DOMAIN) {
    if (!Object.prototype.hasOwnProperty.call(SEED_BY_DOMAIN, d)) continue;
    if (!isActive(d)) continue;
    var list = SEED_BY_DOMAIN[d].journals;
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      jrRegister(r[0], r[1], r[2], r[3], r[4], 'builtin', d);
    }
  }

  // 2) 别名（仅当目标领域已激活、rec 已存在时才登记）
  for (var a in ALIAS) {
    if (!Object.prototype.hasOwnProperty.call(ALIAS, a)) continue;
    var target = JIDX.byName[normJName(ALIAS[a])];
    if (target) JIDX.byName[normJName(a)] = target;
  }

  // 3) 在线分区表（覆盖内置同 ISSN / 同刊名；这是权威数据，压过手搓种子表）
  var rows = (JR_ONLINE && JR_ONLINE.rows) || [];
  for (var o = 0; o < rows.length; o++) {
    var r = rows[o];
    jrRegister(r.n, (r.i || '').split(';'), r.f, r.q, r.k, 'online', null, {
      cnname: r.c || '',
      top: r.t ? 1 : 0,
      warn: r.w || '',
      subs: r.s || [],
      group: r.g || ''
    });
  }

  // 4) 用户自定义覆盖（始终注册，最后写胜出）
  if (typeof Settings !== 'undefined' && Settings.data && Settings.data.journalOverrides) {
    var ov = Settings.data.journalOverrides;
    for (var k = 0; k < ov.length; k++) {
      jrRegister(ov[k].name, ov[k].issns, ov[k].if, ov[k].q, ov[k].cas, 'import', null);
    }
  }
}

/* 供设置面板使用：返回各领域的 {label,total,active} */
function jrDomainStats() {
  var out = {};
  for (var d in SEED_BY_DOMAIN) {
    if (!Object.prototype.hasOwnProperty.call(SEED_BY_DOMAIN, d)) continue;
    out[d] = { label: SEED_BY_DOMAIN[d].label, total: SEED_BY_DOMAIN[d].journals.length, active: false };
  }
  var active = (typeof Settings !== 'undefined' && Settings.data && Settings.data.activeDomains) || null;
  if (!active) {
    for (var e in out) out[e].active = true;
  } else {
    for (var f in out) out[f].active = active.indexOf(f) >= 0;
  }
  return out;
}

jrBuildIndex();

/**
 * 查期刊信息。严格匹配：ISSN 全等 > 规范化刊名全等 > 未知。
 * 绝不做子串或首字母缩略的模糊猜测。
 */
function lookupJournal(art) {
  // ISSN 优先：efetch 会给多个（print / electronic / linking）
  var cands = (art.issns || []).concat([art.issn, art.issnLinking, art.issnPrint]);
  for (var i = 0; i < cands.length; i++) {
    var k = normIssn(cands[i]);
    if (k && JIDX.byIssn[k]) return JIDX.byIssn[k];
  }
  // 其次刊名全等（规范化后），绝不做子串猜测
  var names = [art.journal, art.journalISO, art.journalFull, art.journalAbbr];
  for (var j = 0; j < names.length; j++) {
    var nk = normJName(names[j]);
    if (nk && JIDX.byName[nk]) return JIDX.byName[nk];
  }
  return {
    name: art.journal || art.journalISO || art.journalFull || art.journalAbbr || i18n('未知期刊'),
    if: null, q: null, quartile: 'NA', cas: 0, src: 'unknown', domain: null
  };
}

/** 导入用户自备分区表 CSV：表头需含 issn,name,if,quartile[,cas] */
function importJournalCSV(text) {
  var lines = String(text).replace(/^\ufeff/, '').split(/\r?\n/).filter(function (l) { return l.trim(); });
  if (!lines.length) return { ok: 0, err: i18n('文件为空') };
  var head = parseCsvLine(lines[0]).map(function (h) { return h.trim().toLowerCase(); });
  var ci = {
    issn: head.indexOf('issn'),
    name: head.indexOf('name'),
    if: head.indexOf('if'),
    q: head.indexOf('quartile'),
    cas: head.indexOf('cas')
  };
  if (ci.q < 0) ci.q = head.indexOf(i18n('分区'));
  if (ci.if < 0) ci.if = head.indexOf(i18n('影响因子'));
  if (ci.name < 0) ci.name = head.indexOf(i18n('刊名'));
  if (ci.issn < 0 && ci.name < 0) return { ok: 0, err: i18n('缺少 issn 或 name 列') };

  var rows = [];
  for (var i = 1; i < lines.length; i++) {
    var c = parseCsvLine(lines[i]);
    var nm = ci.name >= 0 ? (c[ci.name] || '').trim() : '';
    var iss = ci.issn >= 0 ? (c[ci.issn] || '').trim() : '';
    if (!nm && !iss) continue;
    var ifv = ci.if >= 0 ? parseFloat(c[ci.if]) : NaN;
    var q = ci.q >= 0 ? String(c[ci.q] || '').trim().toUpperCase() : '';
    if (q && !/^Q[1-4]$/.test(q)) q = ('Q' + q.replace(/\D/g, '')).slice(0, 2);
    if (!/^Q[1-4]$/.test(q)) q = 'NA';
    var cas = ci.cas >= 0 ? parseInt(c[ci.cas], 10) : 0;
    rows.push({
      name: nm || iss,
      issns: iss ? iss.split(/[;|/ ]+/) : [],
      if: isNaN(ifv) ? null : ifv,
      q: q,
      cas: cas || 0
    });
  }
  if (!rows.length) return { ok: 0, err: i18n('没有解析出有效数据行') };

  // 持久化后重建索引，保证刷新后依然生效
  if (typeof Settings !== 'undefined' && Settings.data) {
    Settings.data.journalOverrides = rows;
    Settings.save();
  }
  jrBuildIndex();
  return { ok: rows.length, err: '' };
}

/**
 * CSV 单行切分。
 *
 * strict = true 只认逗号，用于在线分区表——它的 issn 列内部用 ';' 串联
 * 多个刊号（"0022-0345;1544-0591"），宽松模式会把它劈成两列，导致后面
 * if / quartile / cas / top / sub / warn 全部整体错位一格。
 *
 * strict = false（默认）分号与制表符也当分隔符，用于用户自备 CSV，
 * 容忍 Excel 各地区导出的分隔符方言。
 */
function parseCsvLine(line, strict) {
  var out = [], cur = '', q = false;
  for (var i = 0; i < line.length; i++) {
    var ch = line[i];
    if (q) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; }
        else q = false;
      } else cur += ch;
    } else {
      if (ch === '"') q = true;
      else if (ch === ',' || (!strict && (ch === ';' || ch === '\t'))) { out.push(cur); cur = ''; }
      else cur += ch;
    }
  }
  out.push(cur);
  return out;
}
