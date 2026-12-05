import React,{useEffect,useState} from 'react';
import {
  ActivityIndicator,Alert,FlatList,KeyboardAvoidingView,Platform,SafeAreaView,
  ScrollView,StyleSheet,Text,TextInput,TouchableOpacity,View
} from 'react-native';
import {StatusBar} from 'expo-status-bar';

const API_URL=process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000/api';
type EventItem={
  id:string;title:string;description:string|null;city:string;neighborhood:string;
  startsAt:string;priceInr:number;capacity:number;goingCount:number;spotsLeft:number;
  category:string;host:{name:string;verified:boolean};
};
type User={id:string;name:string;email:string;city:string;interests:string[]};
type Screen='events'|'create'|'profile';

export default function App(){
  const [token,setToken]=useState<string|null>(null);
  const [user,setUser]=useState<User|null>(null);
  const [events,setEvents]=useState<EventItem[]>([]);
  const [screen,setScreen]=useState<Screen>('events');
  const [loading,setLoading]=useState(false);
  const [busy,setBusy]=useState(false);
  const [authMode,setAuthMode]=useState<'login'|'register'>('login');
  const [email,setEmail]=useState('');const [password,setPassword]=useState('');
  const [name,setName]=useState('');const [city,setCity]=useState('Pune');
  const [title,setTitle]=useState('');const [description,setDescription]=useState('');
  const [category,setCategory]=useState('local');const [neighborhood,setNeighborhood]=useState('');
  const [venueName,setVenueName]=useState('');const [startsAt,setStartsAt]=useState('');
  const [priceInr,setPriceInr]=useState('0');const [capacity,setCapacity]=useState('8');

  async function request(path:string,options:RequestInit={}){
    const response=await fetch(API_URL+path,{
      ...options,
      headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(options.headers??{})}
    });
    const json=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(json.message??'Request failed ('+response.status+')');
    return json.data;
  }

  async function loadEvents(){
    setLoading(true);
    try{setEvents(await request('/events?city='+encodeURIComponent(user?.city??city)));}
    catch(error){Alert.alert('Could not load experiences',String(error));}
    finally{setLoading(false);}
  }

  async function authenticate(){
    setBusy(true);
    try{
      const data=await request('/auth/'+authMode,{method:'POST',body:JSON.stringify(
        authMode==='login'?{email,password}:{email,password,name,city}
      )});
      setToken(data.token);setUser(data.user);setScreen('events');
    }catch(error){Alert.alert('Sign in failed',String(error));}
    finally{setBusy(false);}
  }

  useEffect(()=>{if(token)loadEvents();},[token,user?.city]);

  async function join(event:EventItem){
    setBusy(true);
    try{
      const result=await request('/events/'+event.id+'/join',{method:'POST',body:'{}'});
      Alert.alert(result.status==='waitlisted'?'Added to waitlist':'You are in!',result.status==='waitlisted'?'We will let you know if a spot opens.':'Your place is confirmed.');
      await loadEvents();
    }catch(error){Alert.alert('Could not join',String(error));}
    finally{setBusy(false);}
  }

  async function createEvent(){
    setBusy(true);
    try{
      const date=new Date(startsAt);
      if(Number.isNaN(date.getTime()))throw new Error('Enter a valid date and time, e.g. 2026-12-20T19:00:00+05:30');
      await request('/events',{method:'POST',body:JSON.stringify({
        title,description,category,city:user?.city??city,neighborhood,venueName,
        startsAt:date.toISOString(),priceInr:Number(priceInr),capacity:Number(capacity)
      })});
      Alert.alert('Experience created','Your event is live.');
      setTitle('');setDescription('');setScreen('events');await loadEvents();
    }catch(error){Alert.alert('Could not create event',String(error));}
    finally{setBusy(false);}
  }

  if(!token){
    return <SafeAreaView style={styles.safe}><StatusBar style="dark"/>
      <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':undefined} style={styles.auth}>
        <Text style={styles.brand}>AFTERHOURS</Text><Text style={styles.heading}>Make room for real life.</Text>
        <Text style={styles.muted}>Find something to do. Meet people. Make it a regular thing.</Text>
        {authMode==='register'?<Field label="Your name" value={name} onChangeText={setName}/>:null}
        <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address"/>
        <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry/>
        {authMode==='register'?<Field label="City" value={city} onChangeText={setCity}/>:null}
        <PrimaryButton title={busy?'Please wait…':authMode==='login'?'Sign in':'Create account'} onPress={authenticate} disabled={busy}/>
        <TouchableOpacity onPress={()=>setAuthMode(authMode==='login'?'register':'login')}>
          <Text style={styles.switch}>{authMode==='login'?'New here? Create an account':'Already have an account? Sign in'}</Text>
        </TouchableOpacity>
      </KeyboardAvoidingView>
    </SafeAreaView>;
  }

  return <SafeAreaView style={styles.safe}><StatusBar style="dark"/>
    <View style={styles.header}>
      <View><Text style={styles.brand}>AFTERHOURS</Text><Text style={styles.greeting}>Good to see you, {user?.name?.split(' ')[0]??'there'}.</Text></View>
      <TouchableOpacity onPress={()=>{setToken(null);setUser(null);}}><Text style={styles.signout}>Sign out</Text></TouchableOpacity>
    </View>
    <View style={styles.tabs}>
      <Tab title="Discover" active={screen==='events'} onPress={()=>setScreen('events')}/>
      <Tab title="Host" active={screen==='create'} onPress={()=>setScreen('create')}/>
      <Tab title="Profile" active={screen==='profile'} onPress={()=>setScreen('profile')}/>
    </View>
    {screen==='events'?<View style={styles.content}>
      <Text style={styles.heading}>Find your people.</Text><Text style={styles.muted}>Experiences happening around {user?.city??city}.</Text>
      {loading?<ActivityIndicator style={{marginTop:30}}/>:<FlatList data={events} keyExtractor={item=>item.id} contentContainerStyle={styles.list}
        onRefresh={loadEvents} refreshing={loading}
        renderItem={({item})=><View style={styles.card}>
          <Text style={styles.category}>{item.category.toUpperCase()} · {item.neighborhood}</Text>
          <Text style={styles.cardTitle}>{item.title}</Text>
          {item.description?<Text style={styles.cardDescription}>{item.description}</Text>:null}
          <Text style={styles.meta}>{new Date(item.startsAt).toLocaleString()} · ₹{item.priceInr}</Text>
          <Text style={styles.meta}>{item.goingCount}/{item.capacity} going · {item.spotsLeft} spots left · Hosted by {item.host.name}</Text>
          <PrimaryButton title={busy?'Please wait…':item.spotsLeft>0?'Join experience':'Join waitlist'} onPress={()=>join(item)} disabled={busy}/>
        </View>}
        ListEmptyComponent={<Text style={styles.muted}>No upcoming experiences found. Be the first to host one.</Text>}/>}
    </View>:null}
    {screen==='create'?<ScrollView contentContainerStyle={styles.form}>
      <Text style={styles.heading}>Host an experience</Text><Text style={styles.muted}>Small plans can turn into lasting connections.</Text>
      <Field label="Title" value={title} onChangeText={setTitle}/>
      <Field label="Description" value={description} onChangeText={setDescription}/>
      <Field label="Category (dinner, music, sports, workshop…)" value={category} onChangeText={setCategory}/>
      <Field label="Neighborhood" value={neighborhood} onChangeText={setNeighborhood}/>
      <Field label="Venue" value={venueName} onChangeText={setVenueName}/>
      <Field label="Start date/time (ISO format)" value={startsAt} onChangeText={setStartsAt} placeholder="2026-12-20T19:00:00+05:30"/>
      <Field label="Price (INR)" value={priceInr} onChangeText={setPriceInr} keyboardType="numeric"/>
      <Field label="Capacity" value={capacity} onChangeText={setCapacity} keyboardType="numeric"/>
      <PrimaryButton title={busy?'Creating…':'Publish experience'} onPress={createEvent} disabled={busy}/>
    </ScrollView>:null}
    {screen==='profile'?<View style={styles.content}>
      <Text style={styles.heading}>Your profile</Text>
      <View style={styles.card}><Text style={styles.cardTitle}>{user?.name}</Text>
        <Text style={styles.meta}>{user?.email}</Text><Text style={styles.meta}>{user?.city}</Text>
        <Text style={styles.muted}>Profile editing and interest selection are available through the API; the next UI pass will add them here.</Text>
      </View>
    </View>:null}
  </SafeAreaView>;
}

function Field(props:any){return <View style={styles.field}><Text style={styles.label}>{props.label}</Text><TextInput {...props} style={styles.input} placeholderTextColor="#8B8B8B" autoCapitalize={props.keyboardType==='email-address'?'none':'sentences'}/></View>}
function PrimaryButton({title,onPress,disabled}:{title:string;onPress:()=>void;disabled?:boolean}){return <TouchableOpacity onPress={onPress} disabled={disabled} style={[styles.primary,disabled&&{opacity:0.55}]}><Text style={styles.primaryText}>{title}</Text></TouchableOpacity>}
function Tab({title,active,onPress}:{title:string;active:boolean;onPress:()=>void}){return <TouchableOpacity onPress={onPress} style={[styles.tab,active&&styles.activeTab]}><Text style={[styles.tabText,active&&styles.activeTabText]}>{title}</Text></TouchableOpacity>}

const styles=StyleSheet.create({
  safe:{flex:1,backgroundColor:'#F7F5F0'},auth:{flex:1,justifyContent:'center',padding:28},
  brand:{fontSize:12,fontWeight:'900',letterSpacing:3,color:'#B45C3C',marginBottom:18},
  heading:{fontSize:30,fontWeight:'800',color:'#20201E',lineHeight:36,marginBottom:8},
  greeting:{fontSize:19,fontWeight:'700',color:'#20201E',marginTop:4},
  muted:{fontSize:14,color:'#77736D',lineHeight:21,marginBottom:18},
  header:{paddingHorizontal:22,paddingTop:18,paddingBottom:14,flexDirection:'row',justifyContent:'space-between',alignItems:'center'},
  signout:{fontSize:13,fontWeight:'700',color:'#B45C3C'},
  tabs:{flexDirection:'row',paddingHorizontal:18,gap:8,paddingBottom:10},
  tab:{paddingVertical:10,paddingHorizontal:16,borderRadius:20,backgroundColor:'#ECE9E2'},
  activeTab:{backgroundColor:'#282824'},tabText:{fontSize:13,fontWeight:'700',color:'#555'},activeTabText:{color:'#FFF'},
  content:{flex:1,paddingHorizontal:22,paddingTop:14},list:{paddingTop:12,paddingBottom:32,gap:12},
  card:{backgroundColor:'#FFF',padding:18,borderRadius:18,marginBottom:12,borderWidth:1,borderColor:'#E9E5DC'},
  category:{fontSize:10,fontWeight:'800',letterSpacing:1.2,color:'#B45C3C',marginBottom:8},
  cardTitle:{fontSize:19,fontWeight:'800',color:'#252522',marginBottom:8},
  cardDescription:{fontSize:14,color:'#6C6963',lineHeight:21,marginBottom:12},
  meta:{fontSize:12,color:'#77736D',marginBottom:7},
  form:{padding:22,paddingBottom:50},field:{marginBottom:14},
  label:{fontSize:12,fontWeight:'700',color:'#5F5B55',marginBottom:6},
  input:{backgroundColor:'#FFF',borderWidth:1,borderColor:'#E3DED4',borderRadius:12,paddingHorizontal:14,paddingVertical:12,fontSize:15,color:'#242421'},
  primary:{backgroundColor:'#B45C3C',paddingVertical:14,paddingHorizontal:18,borderRadius:12,alignItems:'center',marginTop:10},
  primaryText:{color:'#FFF',fontWeight:'800',fontSize:14},switch:{marginTop:22,textAlign:'center',color:'#B45C3C',fontWeight:'700'}
});