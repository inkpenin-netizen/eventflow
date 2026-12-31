CREATE TABLE tag_settings(event TEXT PRIMARY KEY REFERENCES events,config TEXT);
--> statement-breakpoint
CREATE TABLE tag_consent(visitor TEXT PRIMARY KEY REFERENCES registrations,category TEXT DEFAULT 'Visitor',source TEXT DEFAULT 'Online',sharing INTEGER DEFAULT 0,notice TEXT,updated TEXT DEFAULT CURRENT_TIMESTAMP);
--> statement-breakpoint
CREATE VIEW visitors AS SELECT r.id,r.id as ref,r.token as ticket,r.event_id as event,r.name,r.mobile,r.email,json_extract(r.form_values,'$.organization') as company,r.form_values as details,coalesce(c.category,'Visitor') as category,coalesce(c.source,'Online') as source,coalesce(c.sharing,0) as consent,r.status!='active' as revoked,r.created_at as created FROM registrations r LEFT JOIN tag_consent c ON r.id=c.visitor;
--> statement-breakpoint
CREATE TABLE companies(id INTEGER PRIMARY KEY,event TEXT REFERENCES events,name TEXT,contact TEXT,email TEXT,phone TEXT,description TEXT,logo TEXT,password TEXT DEFAULT '',active INTEGER DEFAULT 1,UNIQUE(event,name));
--> statement-breakpoint
CREATE TABLE stalls(id INTEGER PRIMARY KEY,event TEXT REFERENCES events,company INTEGER REFERENCES companies,number TEXT,location TEXT,active INTEGER DEFAULT 1,UNIQUE(event,number));
--> statement-breakpoint
CREATE TABLE roles(id INTEGER PRIMARY KEY,event TEXT REFERENCES events,user TEXT COLLATE NOCASE,name TEXT,role TEXT CHECK(role IN('exhibitor','staff')),company INTEGER REFERENCES companies,stall INTEGER REFERENCES stalls,counter TEXT,UNIQUE(event,user));
--> statement-breakpoint
CREATE TABLE templates(id INTEGER PRIMARY KEY,event TEXT REFERENCES events,parent INTEGER REFERENCES templates,version INTEGER,name TEXT,category TEXT,art TEXT,config TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
--> statement-breakpoint
CREATE INDEX template_event ON templates(event,parent);
--> statement-breakpoint
CREATE TABLE batches(id INTEGER PRIMARY KEY,event TEXT REFERENCES events,template INTEGER REFERENCES templates,name TEXT,qty INTEGER,prefix TEXT,start INTEGER,config TEXT,selection TEXT,creator TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP,UNIQUE(event,name));
--> statement-breakpoint
CREATE TABLE jobs(id INTEGER PRIMARY KEY,event TEXT REFERENCES events,batch INTEGER REFERENCES batches,kind TEXT,status TEXT DEFAULT 'QUEUED',done INTEGER DEFAULT 0,part INTEGER DEFAULT 0,path TEXT,error TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP,updated TEXT DEFAULT CURRENT_TIMESTAMP);
--> statement-breakpoint
CREATE INDEX job_batch ON jobs(batch,kind,status);
--> statement-breakpoint
CREATE TABLE tags(id INTEGER PRIMARY KEY,event TEXT REFERENCES events,batch INTEGER REFERENCES batches,serial TEXT,token TEXT NOT NULL UNIQUE,status TEXT DEFAULT 'AVAILABLE' CHECK(status IN('AVAILABLE','ASSIGNED','LOST','VOID','REPLACED')),visitor TEXT REFERENCES registrations,created TEXT DEFAULT CURRENT_TIMESTAMP,printed TEXT,assigned TEXT,retired TEXT,UNIQUE(event,serial));
--> statement-breakpoint
CREATE UNIQUE INDEX active_tag ON tags(event,visitor) WHERE status='ASSIGNED';
--> statement-breakpoint
CREATE INDEX tag_batch ON tags(batch,id);
--> statement-breakpoint
CREATE INDEX tag_status ON tags(event,status);
--> statement-breakpoint
CREATE TABLE assignments(id INTEGER PRIMARY KEY,event TEXT REFERENCES events,tag INTEGER UNIQUE REFERENCES tags,visitor TEXT REFERENCES registrations,operator TEXT,previous INTEGER REFERENCES tags,reason TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
--> statement-breakpoint
CREATE TABLE admissions(id INTEGER PRIMARY KEY,event TEXT REFERENCES events,visitor TEXT REFERENCES registrations,tag INTEGER REFERENCES tags,operator TEXT,counter TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
--> statement-breakpoint
CREATE INDEX admission_time ON admissions(event,visitor,created);
--> statement-breakpoint
CREATE TABLE leads(id INTEGER PRIMARY KEY,event TEXT REFERENCES events,visitor TEXT REFERENCES registrations,company INTEGER REFERENCES companies,stall INTEGER REFERENCES stalls,priority TEXT DEFAULT 'WARM',status TEXT DEFAULT 'NEW',products TEXT,followup TEXT,staff TEXT,visits INTEGER DEFAULT 1,created TEXT DEFAULT CURRENT_TIMESTAMP,updated TEXT DEFAULT CURRENT_TIMESTAMP,UNIQUE(event,visitor,stall));
--> statement-breakpoint
CREATE INDEX lead_scope ON leads(event,company,stall,updated);
--> statement-breakpoint
CREATE TABLE visits(id INTEGER PRIMARY KEY,event TEXT REFERENCES events,lead INTEGER REFERENCES leads,staff TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
--> statement-breakpoint
CREATE TABLE notes(id INTEGER PRIMARY KEY,lead INTEGER REFERENCES leads,staff TEXT,body TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
--> statement-breakpoint
CREATE TABLE audit(id INTEGER PRIMARY KEY,event TEXT REFERENCES events,user TEXT,action TEXT,detail TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
--> statement-breakpoint
CREATE INDEX audit_event ON audit(event,id);
--> statement-breakpoint
CREATE TABLE tag_requests(id TEXT PRIMARY KEY,user TEXT,event TEXT,route TEXT,result TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
--> statement-breakpoint
CREATE TABLE tag_art(art TEXT,event TEXT REFERENCES events,iw INTEGER,ih INTEGER,PRIMARY KEY(event,art));
