@'
from collections import deque
layout = [
'__......___',
'_..#..#..__',
'.........._',
'..G..#.....',
'.......#...',
'.S.#.G...#.',
'....#......',
'_....._..G.',
'__#..._....',
'___.....#._',
'____....___',
]
start=(1,5)
goals={(2,3):0,(5,5):1,(9,7):2}
# Matrix columns are world vectors for local X/Y/Z.
I=((1,0,0),(0,1,0),(0,0,1))
def mul(a,b):
 return tuple(tuple(sum(a[r][k]*b[k][c] for k in range(3)) for c in range(3)) for r in range(3))
rot={
 'W':((1,0,0),(0,0,1),(0,-1,0)), # X axis -90
 'S':((1,0,0),(0,0,-1),(0,1,0)),
 'D':((0,1,0),(-1,0,0),(0,0,1)), # Z axis -90
 'A':((0,-1,0),(1,0,0),(0,0,1)),
}
# face labels in world dir for check using matrix local->world. local Y is 7ball; stamp requires local +Y -> world down; local -Z -> world north.
def stamp(m):
 local_y=(m[0][1],m[1][1],m[2][1])
 local_minus_z=(-m[0][2],-m[1][2],-m[2][2])
 return local_y==(0,-1,0) and local_minus_z==(0,0,-1)
queue=deque([(start[0],start[1],I,0,'')]); seen={(start[0],start[1],I,0)}
solution=None
while queue:
 x,z,m,mask,path=queue.popleft()
 if mask==7:
  solution=path;break
 for k,(dx,dz) in {'W':(0,-1),'S':(0,1),'D':(1,0),'A':(-1,0)}.items():
  nx,nz=x+dx,z+dz
  if not (0<=nx<11 and 0<=nz<11) or layout[nz][nx] in '#_': continue
  nm=mul(rot[k],m)
  nmask=mask
  if (nx,nz) in goals and stamp(nm): nmask |= 1<<goals[(nx,nz)]
  state=(nx,nz,nm,nmask)
  if state not in seen:
   seen.add(state);queue.append((*state,path+k))
print('solution',solution,'moves',len(solution) if solution else None,'states',len(seen))
if solution:
 x,z=start;m=I;mask=0
 for i,k in enumerate(solution,1):
  dx,dz={'W':(0,-1),'S':(0,1),'D':(1,0),'A':(-1,0)}[k];x+=dx;z+=dz;m=mul(rot[k],m)
  if (x,z) in goals:
   print(i,k,(x,z),'stamp',stamp(m),'goal',goals[(x,z)] if stamp(m) else 'no')
 print('end',x,z)
'@ | python -