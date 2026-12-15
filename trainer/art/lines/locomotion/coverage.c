#include <math.h>
#include <stdint.h>
#include <stdlib.h>
#include <float.h>

typedef struct { float x,y,z,u,v,r,g,b,l; } Vertex;
typedef struct { float r,g,b,z,id; } Pixel;

void skin(int count,const float *positions,const float *normals,const int32_t *joints,
          const float *weights,const float *matrices,float *output) {
    for(int i=0;i<count;i++){
        float *dst=output+6*i;
        const float *p=positions+3*i,*n=normals+3*i;
        for(int j=0;j<4;j++){
            const float w=weights[i*4+j];
            if(w<=0) continue;
            const float *matrix=matrices+16*joints[4*i+j];
            for(int k=0;k<3;k++){
                const float *m=matrix+k*4;
                dst[k]+=w*(m[0]*p[0]+m[1]*p[1]+m[2]*p[2]+m[3]);
                dst[k+3]+=w*(m[0]*n[0]+m[1]*n[1]+m[2]*n[2]);
            }
        }
    }
}

void raster(int width,int height,int vertexCount,int indexCount,int texW,int texH,int label,
            const float *camera,const float *points,const float *uv,const float *tint,
            const int32_t *indices,const uint8_t *texture,Pixel *screen){
    Vertex *vertices=malloc(sizeof(Vertex)*vertexCount);
    for(int i=0;i<vertexCount;i++){
        const float *p=points+i*6;
        const float x=p[0]-camera[0], y=p[1]-camera[1], z=p[2]-camera[2];
        float nx=p[3],ny=p[4],nz=p[5];
        const float d=x*camera[3]+y*camera[4]+z*camera[5];
        const float scale=camera[12]/d;
        Vertex *v=&vertices[i];
        v->x=width*.5f+scale*(x*camera[6]+y*camera[7]+z*camera[8]);
        v->y=height*.5f-scale*(x*camera[9]+y*camera[10]+z*camera[11]);
        v->z=d;
        v->u=uv[i*2];v->v=uv[i*2+1];
        v->r=tint[3*i];v->g=tint[3*i+1];v->b=tint[3*i+2];
        float key=fmaxf(0,-.51f*nx+.73f*ny-.455f*nz);
        float rim=fmaxf(0,.64f*nx+.59f*ny+.49f*nz);
        v->l=.54f+.67f*key+.52f*rim;
    }
    for(int i=0;i<indexCount;i+=3){
        Vertex a=vertices[indices[i]],b=vertices[indices[i+1]],c=vertices[indices[i+2]];
        int left=fmaxf(0,ceilf(fminf(a.x,fminf(b.x,c.x))-.5f));
        int right=fminf(width-1,floorf(fmaxf(a.x,fmaxf(b.x,c.x))-.5f));
        if(left>right) continue;
        int top=fmaxf(0,ceilf(fminf(a.y,fminf(b.y,c.y))-.5f));
        int bottom=fminf(height-1,floorf(fmaxf(a.y,fmaxf(b.y,c.y))-.5f));
        if(top>bottom) continue;
        float abx=b.x-a.x,acx=c.x-a.x,aby=b.y-a.y,acy=c.y-a.y;
        float det=abx*acy-aby*acx;
        if(fabsf(det)<1e-8f) continue;
        float inv=1.f/det;
        for(int y=top;y<=bottom;y++) for(int x=left;x<=right;x++){
            float px=x+.5f-a.x,py=y+.5f-a.y;
            float s=(px*acy-py*acx)*inv,t=(py*abx-px*aby)*inv,r=1-s-t;
            if(fminf(r,fminf(s,t))<0) continue;
            Pixel *out=&screen[y*width+x];
            float depth=r*a.z+s*b.z+t*c.z;
            if(depth>out->z) continue;
            float u=r*a.u+s*b.u+t*c.u,v=r*a.v+s*b.v+t*c.v;
            const uint8_t *pixel=texture+4*((int)((u-floorf(u))*texW)%texW+texW*((int)((v-floorf(v))*texH)%texH));
            if(pixel[3]<108) continue;
            float light=r*a.l+s*b.l+t*c.l;
            out->r=light*pixel[0]*(r*a.r+s*b.r+t*c.r);
            out->g=light*pixel[1]*(r*a.g+s*b.g+t*c.g);
            out->b=light*pixel[2]*(r*a.b+s*b.b+t*c.b);
            out->z=depth;
            out->id=label;
        }
    }
    free(vertices);
}
